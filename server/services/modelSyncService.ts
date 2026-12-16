import { modelCatalogService, type CatalogDiff } from './modelCatalogService.ts';
import { upstreamGatewayService, type GatewayErrorCode } from './upstreamGatewayService.ts';

export type SyncRunStatus = 'idle' | 'success' | 'stale' | 'error';

export interface SyncState {
  status: SyncRunStatus;
  inProgress: boolean;
  lastSyncedAt: string | null;
  lastCheckedAt: string | null;
  lastTrigger: 'manual' | 'scheduled' | null;
  lastDurationMs: number | null;
  lastDiff: CatalogDiff | null;
  lastErrorCode: GatewayErrorCode | null;
  lastErrorMessage: string | null;
  nextScheduledSyncAt: string | null;
  intervalMinutes: number;
}

const SYNC_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const MANUAL_COOLDOWN_MS = 10 * 1000; // Prevent excessive repeated manual syncs

export class ModelSyncService {
  private timer: NodeJS.Timeout | null = null;
  private lastManualAttemptMs = 0;
  private activeSyncPromise: Promise<{ ok: boolean; skipped?: boolean; state: SyncState }> | null = null;

  private state: SyncState = {
    status: 'idle',
    inProgress: false,
    lastSyncedAt: null,
    lastCheckedAt: null,
    lastTrigger: null,
    lastDurationMs: null,
    lastDiff: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    nextScheduledSyncAt: null,
    intervalMinutes: 30,
  };

  getState(): SyncState {
    return { ...this.state };
  }

  /**
   * Synchronizes models from upstream 9Router.
   * Deduplicates concurrent sync calls by awaiting the active promise.
   * On failure, preserves the last valid catalog and marks status as 'stale'.
   */
  async syncModels(
    trigger: 'manual' | 'scheduled'
  ): Promise<{ ok: boolean; skipped?: boolean; state: SyncState }> {
    if (this.activeSyncPromise) {
      return this.activeSyncPromise;
    }

    const nowMs = Date.now();
    if (trigger === 'manual' && nowMs - this.lastManualAttemptMs < MANUAL_COOLDOWN_MS) {
      return {
        ok: true,
        skipped: true,
        state: this.getState(),
      };
    }

    if (trigger === 'manual') {
      this.lastManualAttemptMs = nowMs;
    }

    this.state.inProgress = true;
    const startMs = Date.now();

    const promise = (async () => {
      try {
        const result = await upstreamGatewayService.getModels();
        const durationMs = Date.now() - startMs;

        this.state.lastCheckedAt = result.checkedAt;
        this.state.lastTrigger = trigger;
        this.state.lastDurationMs = durationMs;

        if (!result.ok) {
          const hasPreviousData = modelCatalogService.getSummary().totalModels > 0;
          this.state.status = hasPreviousData ? 'stale' : 'error';
          this.state.lastErrorCode = result.errorCode ?? 'unavailable';
          this.state.lastErrorMessage = result.errorMessage ?? 'Upstream synchronization failed.';
          return { ok: false, state: this.getState() };
        }

        const diff = modelCatalogService.applyUpstreamSnapshot(result.models, result.checkedAt);
        this.state.status = 'success';
        this.state.lastSyncedAt = result.checkedAt;
        this.state.lastDiff = diff;
        this.state.lastErrorCode = null;
        this.state.lastErrorMessage = null;
        return { ok: true, state: this.getState() };
      } finally {
        this.state.inProgress = false;
        this.activeSyncPromise = null;
        this.state.nextScheduledSyncAt = new Date(Date.now() + SYNC_INTERVAL_MS).toISOString();
      }
    })();

    this.activeSyncPromise = promise;
    return promise;
  }

  /**
   * Starts automatic background synchronization every 30 minutes (safe unref timer).
   */
  startScheduler(): void {
    if (this.timer) return;
    this.state.nextScheduledSyncAt = new Date(Date.now() + SYNC_INTERVAL_MS).toISOString();

    // Perform one initial sync on startup only when gateway is configured
    if (upstreamGatewayService.isConfigured()) {
      void this.syncModels('scheduled');
    }

    this.timer = setInterval(() => {
      if (upstreamGatewayService.isConfigured()) {
        void this.syncModels('scheduled');
      }
    }, SYNC_INTERVAL_MS);

    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }
}

export const modelSyncService = new ModelSyncService();
