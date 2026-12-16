import type { UpstreamCapabilities, UpstreamRawModel } from './upstreamGatewayService.ts';

export interface CatalogModel {
  id: string;
  docId: string;
  displayName: string;
  provider: string;
  availableUpstream: boolean;
  enabled: boolean;
  status: 'active' | 'inactive';
  contextWindow: number | null;
  maxOutput: number | null;
  capabilities: UpstreamCapabilities;
  // Provider costs and customer prices stored strictly separately
  providerInputCostPer1M: number | null;
  providerOutputCostPer1M: number | null;
  customerInputPricePer1M: number | null;
  customerOutputPricePer1M: number | null;
  profitMarginPercent: number | null;
  lastSyncedAt: string;
  updatedAt: string;
}

export interface CatalogDiff {
  total: number;
  added: number;
  updated: number;
  deactivated: number;
  providers: string[];
}

export function sanitizeModelDocId(modelId: string): string {
  return modelId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function extractProvider(model: UpstreamRawModel): string {
  if (model.owned_by && model.owned_by.trim()) return model.owned_by.trim();
  if (model.id.includes('/')) return model.id.split('/')[0].trim() || 'upstream';
  return 'upstream';
}

function deriveDisplayName(modelId: string): string {
  const parts = modelId.split('/');
  return parts.length > 1 ? parts.slice(1).join('/') : modelId;
}

export class ModelCatalogService {
  private readonly records = new Map<string, CatalogModel>();

  /**
   * Synchronizes upstream models into the catalog without duplicating records
   * or deleting pricing/history. Marks missing upstream models inactive.
   */
  applyUpstreamSnapshot(models: UpstreamRawModel[], syncedAt: string): CatalogDiff {
    const incomingIds = new Set<string>();
    const providerSet = new Set<string>();
    let added = 0;
    let updated = 0;
    let deactivated = 0;

    for (const raw of models) {
      incomingIds.add(raw.id);
      const provider = extractProvider(raw);
      providerSet.add(provider);

      const existing = this.records.get(raw.id);
      const contextWindow = raw.context_length ?? raw.capabilities?.contextWindow ?? null;
      const maxOutput = raw.max_completion_tokens ?? raw.capabilities?.maxOutput ?? null;
      const capabilities: UpstreamCapabilities = raw.capabilities ?? {};

      if (!existing) {
        this.records.set(raw.id, {
          id: raw.id,
          docId: sanitizeModelDocId(raw.id),
          displayName: deriveDisplayName(raw.id),
          provider,
          availableUpstream: true,
          enabled: true,
          status: 'active',
          contextWindow,
          maxOutput,
          capabilities,
          providerInputCostPer1M: null,
          providerOutputCostPer1M: null,
          customerInputPricePer1M: null,
          customerOutputPricePer1M: null,
          profitMarginPercent: null,
          lastSyncedAt: syncedAt,
          updatedAt: syncedAt,
        });
        added += 1;
      } else {
        const nextStatus: 'active' | 'inactive' = existing.enabled ? 'active' : 'inactive';
        const changed =
          existing.provider !== provider ||
          existing.contextWindow !== contextWindow ||
          existing.maxOutput !== maxOutput ||
          !existing.availableUpstream ||
          existing.status !== nextStatus ||
          JSON.stringify(existing.capabilities) !== JSON.stringify(capabilities);

        this.records.set(raw.id, {
          ...existing,
          provider,
          contextWindow,
          maxOutput,
          capabilities,
          availableUpstream: true,
          status: nextStatus,
          lastSyncedAt: syncedAt,
          updatedAt: changed ? syncedAt : existing.updatedAt,
        });
        if (changed) updated += 1;
      }
    }

    // Mark models no longer present upstream as unavailable/inactive (preserve history & pricing)
    for (const [id, existing] of this.records.entries()) {
      if (!incomingIds.has(id) && (existing.availableUpstream || existing.status === 'active')) {
        this.records.set(id, {
          ...existing,
          availableUpstream: false,
          status: 'inactive',
          updatedAt: syncedAt,
        });
        deactivated += 1;
      }
    }

    return {
      total: this.records.size,
      added,
      updated,
      deactivated,
      providers: Array.from(providerSet).sort(),
    };
  }

  getModels(options?: {
    search?: string;
    provider?: string;
    includeInactive?: boolean;
  }): CatalogModel[] {
    const q = (options?.search || '').trim().toLowerCase();
    const providerFilter = (options?.provider || '').trim().toLowerCase();
    const includeInactive = options?.includeInactive ?? true;

    return Array.from(this.records.values())
      .filter((m) => {
        if (!includeInactive && m.status !== 'active') return false;
        if (providerFilter && providerFilter !== 'all' && m.provider.toLowerCase() !== providerFilter) {
          return false;
        }
        if (q) {
          return (
            m.id.toLowerCase().includes(q) ||
            m.displayName.toLowerCase().includes(q) ||
            m.provider.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  getModelById(modelId: string): CatalogModel | null {
    return this.records.get(modelId) ?? null;
  }

  updateModelAdminFields(
    modelId: string,
    patch: {
      enabled?: boolean;
      providerInputCostPer1M?: number | null;
      providerOutputCostPer1M?: number | null;
      customerInputPricePer1M?: number | null;
      customerOutputPricePer1M?: number | null;
      profitMarginPercent?: number | null;
    }
  ): CatalogModel | null {
    const existing = this.records.get(modelId);
    if (!existing) return null;

    const enabled = patch.enabled !== undefined ? patch.enabled : existing.enabled;

    // Strictly keep provider costs and customer selling prices independent
    const updated: CatalogModel = {
      ...existing,
      enabled,
      status: enabled && existing.availableUpstream ? 'active' : 'inactive',
      providerInputCostPer1M:
        patch.providerInputCostPer1M !== undefined
          ? patch.providerInputCostPer1M
          : existing.providerInputCostPer1M,
      providerOutputCostPer1M:
        patch.providerOutputCostPer1M !== undefined
          ? patch.providerOutputCostPer1M
          : existing.providerOutputCostPer1M,
      customerInputPricePer1M:
        patch.customerInputPricePer1M !== undefined
          ? patch.customerInputPricePer1M
          : existing.customerInputPricePer1M,
      customerOutputPricePer1M:
        patch.customerOutputPricePer1M !== undefined
          ? patch.customerOutputPricePer1M
          : existing.customerOutputPricePer1M,
      profitMarginPercent:
        patch.profitMarginPercent !== undefined
          ? patch.profitMarginPercent
          : existing.profitMarginPercent,
      updatedAt: new Date().toISOString(),
    };

    this.records.set(modelId, updated);
    return updated;
  }

  getSummary(): {
    totalModels: number;
    activeModels: number;
    inactiveModels: number;
    providers: string[];
  } {
    const all = Array.from(this.records.values());
    const activeModels = all.filter((m) => m.status === 'active').length;
    const providerSet = new Set(all.map((m) => m.provider));
    return {
      totalModels: all.length,
      activeModels,
      inactiveModels: all.length - activeModels,
      providers: Array.from(providerSet).sort(),
    };
  }
}

export const modelCatalogService = new ModelCatalogService();
