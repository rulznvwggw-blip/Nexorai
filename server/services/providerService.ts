import { modelCatalogService } from './modelCatalogService.ts';

export interface ProviderSummary {
  slug: string;
  name: string;
  modelCount: number;
  activeModelCount: number;
  connectionStatus: 'connected' | 'stale' | 'unavailable';
  lastCheckedAt: string | null;
  availableModels: string[];
}

export class ProviderService {
  getProviders(syncMeta: {
    status: 'idle' | 'success' | 'stale' | 'error';
    lastCheckedAt: string | null;
  }): ProviderSummary[] {
    const models = modelCatalogService.getModels({ includeInactive: true });
    const grouped = new Map<string, { all: string[]; active: number }>();

    for (const model of models) {
      const entry = grouped.get(model.provider) ?? { all: [], active: 0 };
      if (model.availableUpstream) {
        entry.all.push(model.id);
      }
      if (model.status === 'active') {
        entry.active += 1;
      }
      grouped.set(model.provider, entry);
    }

    const connectionStatus: ProviderSummary['connectionStatus'] =
      syncMeta.status === 'success'
        ? 'connected'
        : syncMeta.status === 'stale'
          ? 'stale'
          : 'unavailable';

    return Array.from(grouped.entries())
      .map(([slug, data]) => ({
        slug,
        name: slug,
        modelCount: data.all.length,
        activeModelCount: data.active,
        connectionStatus,
        lastCheckedAt: syncMeta.lastCheckedAt,
        availableModels: data.all.sort(),
      }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  }
}

export const providerService = new ProviderService();
