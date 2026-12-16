export interface UpstreamCapabilities {
  vision?: boolean;
  pdf?: boolean;
  audioInput?: boolean;
  videoInput?: boolean;
  imageOutput?: boolean;
  audioOutput?: boolean;
  search?: boolean;
  tools?: boolean;
  reasoning?: boolean;
  contextWindow?: number;
  maxOutput?: number;
}

export interface UpstreamRawModel {
  id: string;
  object?: string;
  owned_by?: string;
  created?: number;
  context_length?: number;
  max_completion_tokens?: number;
  capabilities?: UpstreamCapabilities;
}

export type GatewayErrorCode =
  | 'unconfigured'
  | 'invalid_credentials'
  | 'timeout'
  | 'rate_limit'
  | 'invalid_response'
  | 'unavailable';

export interface GatewayFetchResult {
  ok: boolean;
  configured: boolean;
  reachable: boolean;
  checkedAt: string;
  models: UpstreamRawModel[];
  errorCode?: GatewayErrorCode;
  errorMessage?: string;
  httpStatus?: number;
}

function readUpstreamConfig(): { baseUrl: string | null; apiKey: string | null } {
  const rawUrl = (
    process.env.NEXORA_UPSTREAM_URL ||
    process.env.NINEROUTER_BASE_URL ||
    ''
  ).trim();
  const rawKey = (
    process.env.NEXORA_UPSTREAM_API_KEY ||
    process.env.NINEROUTER_API_KEY ||
    ''
  ).trim();

  if (!rawUrl || !rawKey) {
    return { baseUrl: null, apiKey: null };
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { baseUrl: null, apiKey: null };
    }
    return {
      baseUrl: rawUrl.replace(/\/+$/, ''),
      apiKey: rawKey,
    };
  } catch {
    return { baseUrl: null, apiKey: null };
  }
}

function normalizeCapabilities(raw?: UpstreamCapabilities): UpstreamCapabilities | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: UpstreamCapabilities = {};
  if (typeof raw.vision === 'boolean') out.vision = raw.vision;
  if (typeof raw.pdf === 'boolean') out.pdf = raw.pdf;
  if (typeof raw.audioInput === 'boolean') out.audioInput = raw.audioInput;
  if (typeof raw.videoInput === 'boolean') out.videoInput = raw.videoInput;
  if (typeof raw.imageOutput === 'boolean') out.imageOutput = raw.imageOutput;
  if (typeof raw.audioOutput === 'boolean') out.audioOutput = raw.audioOutput;
  if (typeof raw.search === 'boolean') out.search = raw.search;
  if (typeof raw.tools === 'boolean') out.tools = raw.tools;
  if (typeof raw.reasoning === 'boolean') out.reasoning = raw.reasoning;
  if (typeof raw.contextWindow === 'number' && Number.isFinite(raw.contextWindow)) {
    out.contextWindow = raw.contextWindow;
  }
  if (typeof raw.maxOutput === 'number' && Number.isFinite(raw.maxOutput)) {
    out.maxOutput = raw.maxOutput;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export class UpstreamGatewayService {
  private readonly timeoutMs = 8000;

  isConfigured(): boolean {
    const { baseUrl, apiKey } = readUpstreamConfig();
    return Boolean(baseUrl && apiKey);
  }

  private getModelsEndpoint(baseUrl: string): string {
    return baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
  }

  /**
   * Fetches actual model list from 9Router without exposing credentials or internal URLs.
   */
  async getModels(): Promise<GatewayFetchResult> {
    const checkedAt = new Date().toISOString();
    const { baseUrl, apiKey } = readUpstreamConfig();

    if (!baseUrl || !apiKey) {
      return {
        ok: false,
        configured: false,
        reachable: false,
        checkedAt,
        models: [],
        errorCode: 'unconfigured',
        errorMessage:
          'Upstream gateway configuration is incomplete. Set NEXORA_UPSTREAM_URL and NEXORA_UPSTREAM_API_KEY on the server.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.getModelsEndpoint(baseUrl), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          configured: true,
          reachable: true,
          checkedAt,
          httpStatus: response.status,
          models: [],
          errorCode: 'invalid_credentials',
          errorMessage: 'Upstream gateway rejected server credentials.',
        };
      }

      if (response.status === 429) {
        return {
          ok: false,
          configured: true,
          reachable: true,
          checkedAt,
          httpStatus: 429,
          models: [],
          errorCode: 'rate_limit',
          errorMessage: 'Upstream gateway rate limit reached. Please retry later.',
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          configured: true,
          reachable: false,
          checkedAt,
          httpStatus: response.status,
          models: [],
          errorCode: 'unavailable',
          errorMessage: `Upstream gateway returned HTTP ${response.status}.`,
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          configured: true,
          reachable: true,
          checkedAt,
          models: [],
          errorCode: 'invalid_response',
          errorMessage: 'Upstream gateway returned invalid JSON.',
        };
      }

      const rawList = (payload as { data?: unknown })?.data;
      if (!Array.isArray(rawList)) {
        return {
          ok: false,
          configured: true,
          reachable: true,
          checkedAt,
          models: [],
          errorCode: 'invalid_response',
          errorMessage: 'Upstream model list response did not contain a data array.',
        };
      }

      // Deduplicate by model id strictly preserving actual upstream ids
      const seen = new Set<string>();
      const models: UpstreamRawModel[] = [];

      for (const item of rawList) {
        if (!item || typeof item !== 'object') continue;
        const candidate = item as Record<string, unknown>;
        const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const model: UpstreamRawModel = { id };
        if (typeof candidate.object === 'string') model.object = candidate.object;
        if (typeof candidate.owned_by === 'string') model.owned_by = candidate.owned_by;
        if (typeof candidate.created === 'number') model.created = candidate.created;
        if (typeof candidate.context_length === 'number') {
          model.context_length = candidate.context_length;
        }
        if (typeof candidate.max_completion_tokens === 'number') {
          model.max_completion_tokens = candidate.max_completion_tokens;
        }
        const caps = normalizeCapabilities(candidate.capabilities as UpstreamCapabilities | undefined);
        if (caps) model.capabilities = caps;
        models.push(model);
      }

      return {
        ok: true,
        configured: true,
        reachable: true,
        checkedAt,
        httpStatus: response.status,
        models,
      };
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'AbortError';
      return {
        ok: false,
        configured: true,
        reachable: false,
        checkedAt,
        models: [],
        errorCode: isTimeout ? 'timeout' : 'unavailable',
        errorMessage: isTimeout
          ? 'Connection to upstream 9Router gateway timed out.'
          : 'Upstream 9Router gateway is currently unreachable.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Low-cost connection check using model listing endpoint (never executes an LLM completion).
   */
  async checkConnection(): Promise<{
    configured: boolean;
    reachable: boolean;
    checkedAt: string;
    modelCount: number;
    errorCode?: GatewayErrorCode;
    errorMessage?: string;
  }> {
    const result = await this.getModels();
    return {
      configured: result.configured,
      reachable: result.reachable,
      checkedAt: result.checkedAt,
      modelCount: result.models.length,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
    };
  }

  /**
   * Proxies an OpenAI-compatible chat completion request to 9Router.
   * Upstream credentials stay strictly inside this server method.
   */
  async forwardChatCompletion(payload: Record<string, unknown>): Promise<{
    ok: boolean;
    status: number;
    body: unknown;
    errorMessage?: string;
  }> {
    const { baseUrl, apiKey } = readUpstreamConfig();
    if (!baseUrl || !apiKey) {
      return {
        ok: false,
        status: 503,
        body: {
          error: {
            message: 'Upstream 9Router gateway is not configured on this server.',
            type: 'service_unavailable',
            code: 'gateway_unconfigured',
          },
        },
      };
    }

    const endpoint = baseUrl.endsWith('/v1')
      ? `${baseUrl}/chat/completions`
      : `${baseUrl}/v1/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ ...payload, stream: false }),
        signal: controller.signal,
      });

      const body = await response.json().catch(() => ({
        error: { message: 'Upstream gateway returned invalid JSON.', type: 'api_error' },
      }));

      return {
        ok: response.ok,
        status: response.status,
        body,
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: isTimeout ? 504 : 502,
        body: {
          error: {
            message: isTimeout
              ? 'Upstream 9Router request timed out.'
              : 'Unable to reach upstream 9Router gateway.',
            type: 'api_error',
          },
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export const upstreamGatewayService = new UpstreamGatewayService();
