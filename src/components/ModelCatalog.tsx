import { useMemo, useState } from 'react';
import { AlertCircle, LayoutGrid, List, RefreshCw, Search } from 'lucide-react';
import type { ModelsApiResponse } from '../types/marketplace.ts';
import { ModelCard } from './ModelCard.tsx';
import { ProviderIcon } from './icons/ModelIcons.tsx';
import { stripFreeLabel } from '../utils/modelDisplay.ts';

interface ModelCatalogProps {
  modelsData: ModelsApiResponse | null;
  loading: boolean;
  onRefresh?: () => void;
}

function getProviderName(id: string, ownedBy?: string, provider?: string): string {
  if (provider && provider.trim()) return provider;
  if (ownedBy && ownedBy.trim()) return ownedBy;
  if (id.includes('/')) return id.split('/')[0];
  return 'upstream';
}

export function ModelCatalog({ modelsData, loading, onRefresh }: ModelCatalogProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProvider, setSelectedProvider] = useState('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const models = modelsData?.models ?? [];
  const providers = modelsData?.providers ?? [];

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return models.filter((model) => {
      const prov = getProviderName(model.id, model.owned_by, model.provider);
      if (selectedProvider !== 'all' && prov !== selectedProvider) return false;
      if (!q) return true;
      return model.id.toLowerCase().includes(q) || prov.toLowerCase().includes(q);
    });
  }, [models, searchQuery, selectedProvider]);

  if (loading) {
    return (
      <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 text-center text-sm text-[#A1A1AA]">
        Syncing live models from 9Router gateway...
      </div>
    );
  }

  if (models.length === 0) {
    return (
      <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 space-y-3">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#06B6D4] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#FAFAFA]">
              {modelsData?.error || 'Upstream gateway not configured'}
            </h3>
            <p className="text-sm text-[#A1A1AA]">
              Set NEXORA_UPSTREAM_URL and NEXORA_UPSTREAM_API_KEY in server secrets to load actual models.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search models or providers..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#141418] border border-[#27272A] rounded-lg text-[#FAFAFA] placeholder:text-[#A1A1AA]/70 focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
          <div className="flex items-center gap-1 p-1 bg-[#141418] border border-[#27272A] rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setSelectedProvider('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                selectedProvider === 'all' ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'
              }`}
            >
              All ({models.length})
            </button>
            {providers.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setSelectedProvider(p)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  selectedProvider === p ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#141418] border border-[#27272A] rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'grid' ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'}`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'table' ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'}`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh catalog"
              className="inline-flex items-center justify-center w-9 h-9 bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {viewMode === 'grid' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredModels.map((model) => (
            <ModelCard key={model.id} model={model} />
          ))}
        </div>
      ) : (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 font-medium">Model</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Context</th>
                <th className="py-3 px-4 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-sm">
              {filteredModels.map((model) => {
                const prov = getProviderName(model.id, model.owned_by, model.provider);
                const ctx = model.context_length ?? model.capabilities?.contextWindow;
                return (
                  <tr key={model.id} className="hover:bg-[#1A1A20]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <ProviderIcon provider={prov} size={15} />
                        <span className="font-mono text-xs text-[#FAFAFA]">{stripFreeLabel(model.id)}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#A1A1AA]">{prov}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#A1A1AA]">
                      {ctx ? (ctx >= 1_000_000 ? `${(ctx / 1_000_000).toFixed(ctx % 1_000_000 === 0 ? 0 : 1)}M` : `${Math.round(ctx / 1000)}K`) : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#06B6D4] text-right">Available</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
