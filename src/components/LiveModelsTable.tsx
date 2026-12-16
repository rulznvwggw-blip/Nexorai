import { useMemo, useState } from 'react';
import { AlertCircle, RefreshCw, Search } from 'lucide-react';
import type { GatewayModel, ModelsApiResponse } from '../types/marketplace.ts';
import { stripFreeLabel } from '../utils/modelDisplay.ts';

interface LiveModelsTableProps {
  modelsData: ModelsApiResponse | null;
  loading: boolean;
  onRefresh?: () => void;
}

function formatContextWindow(model: GatewayModel): string {
  const value = model.context_length ?? model.contextWindow ?? model.capabilities?.contextWindow;
  if (!value || value <= 0) return '—';
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}K`;
  }
  return String(value);
}

function getProviderName(model: GatewayModel): string {
  if (model.provider && model.provider.trim()) return model.provider;
  if (model.owned_by && model.owned_by.trim()) return model.owned_by;
  if (model.id.includes('/')) return model.id.split('/')[0];
  return 'upstream';
}

function getCapabilitiesList(model: GatewayModel): string[] {
  const caps = model.capabilities;
  if (!caps) return [];
  const list: string[] = [];
  if (caps.vision) list.push('Vision');
  if (caps.reasoning) list.push('Reasoning');
  if (caps.pdf) list.push('PDF');
  if (caps.audioInput) list.push('Audio');
  if (caps.tools) list.push('Tools');
  if (caps.search) list.push('Search');
  return list;
}

function formatPricePer1M(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'Unset';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function LiveModelsTable({
  modelsData,
  loading,
  onRefresh,
}: LiveModelsTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<string>('all');

  const models = modelsData?.models ?? [];
  const providers = modelsData?.providers ?? [];
  const isStale = modelsData?.sync?.status === 'stale';

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return models.filter((model) => {
      const provider = getProviderName(model);
      if (selectedProvider !== 'all' && provider !== selectedProvider) {
        return false;
      }
      if (!q) return true;
      return (
        model.id.toLowerCase().includes(q) ||
        (model.displayName || '').toLowerCase().includes(q) ||
        provider.toLowerCase().includes(q)
      );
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
      <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 space-y-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#06B6D4] shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h3 className="text-base font-semibold text-[#FAFAFA]">
              {modelsData?.error
                ? 'Unable to reach upstream gateway'
                : 'Upstream configuration incomplete'}
            </h3>
            <p className="text-sm text-[#A1A1AA] max-w-2xl leading-relaxed">
              {modelsData?.error
                ? modelsData.error
                : 'Set NEXORA_UPSTREAM_URL and NEXORA_UPSTREAM_API_KEY in server secrets to synchronize live models from your 9Router VPS.'}
            </p>
          </div>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#FAFAFA] bg-[#09090B] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Sync</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {isStale && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Showing last synchronized catalog (stale). Latest sync failed:{' '}
            {modelsData?.sync?.lastErrorMessage || 'Gateway temporarily unavailable.'}
          </span>
        </div>
      )}

      {/* Toolbar: Search + Provider filter tabs + Sync */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter models by ID or provider..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#141418] border border-[#27272A] rounded-lg text-[#FAFAFA] placeholder:text-[#A1A1AA]/70 focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          <div className="flex items-center gap-1 p-1 bg-[#141418] border border-[#27272A] rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setSelectedProvider('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedProvider === 'all'
                  ? 'bg-[#27272A] text-[#FAFAFA]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              All ({models.length})
            </button>
            {providers.map((provider) => (
              <button
                key={provider}
                type="button"
                onClick={() => setSelectedProvider(provider)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedProvider === provider
                    ? 'bg-[#27272A] text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {provider}
              </button>
            ))}
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh models from 9Router"
              className="inline-flex items-center justify-center w-9 h-9 bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live Model Table */}
      <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
              <th className="py-3 px-4 font-medium">Model</th>
              <th className="py-3 px-4 font-medium">Provider</th>
              <th className="py-3 px-4 font-medium">Context</th>
              <th className="py-3 px-4 font-medium hidden md:table-cell">Input / 1M</th>
              <th className="py-3 px-4 font-medium hidden md:table-cell">Output / 1M</th>
              <th className="py-3 px-4 font-medium hidden lg:table-cell">Capabilities</th>
              <th className="py-3 px-4 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#27272A] text-sm">
            {filteredModels.map((model) => {
              const caps = getCapabilitiesList(model);
              return (
                <tr key={model.id} className="hover:bg-[#1A1A20] transition-colors">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-mono text-xs sm:text-[13px] text-[#FAFAFA]">
                      {stripFreeLabel(model.id)}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs sm:text-sm text-[#A1A1AA] whitespace-nowrap">
                    {getProviderName(model)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#A1A1AA] whitespace-nowrap">
                    {formatContextWindow(model)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#A1A1AA] hidden md:table-cell whitespace-nowrap">
                    {formatPricePer1M(model.customerInputPricePer1M)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#A1A1AA] hidden md:table-cell whitespace-nowrap">
                    {formatPricePer1M(model.customerOutputPricePer1M)}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#A1A1AA] hidden lg:table-cell whitespace-nowrap">
                    {caps.length > 0 ? caps.join(' · ') : '—'}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#06B6D4] text-right whitespace-nowrap">
                    {model.status === 'inactive' ? 'Inactive' : 'Available'}
                  </td>
                </tr>
              );
            })}
            {filteredModels.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 px-4 text-center text-sm text-[#A1A1AA]">
                  No models match &ldquo;{searchQuery}&rdquo;.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
