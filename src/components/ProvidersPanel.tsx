import { useEffect, useState } from 'react';
import { ChevronDown, RefreshCw, AlertCircle } from 'lucide-react';
import type { ProviderSummary } from '../types/marketplace.ts';

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ProvidersPanel() {
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [syncStatus, setSyncStatus] = useState<string>('idle');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const loadProviders = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/providers');
      if (!res.ok) {
        throw new Error('Failed to load provider status.');
      }
      const data = (await res.json()) as {
        syncStatus: string;
        lastCheckedAt: string | null;
        providers: ProviderSummary[];
      };
      setProviders(data.providers || []);
      setSyncStatus(data.syncStatus || 'idle');
      setLastCheckedAt(data.lastCheckedAt || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load providers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProviders();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">Providers</h1>
          <p className="text-sm text-[#A1A1AA]">
            Upstream provider status derived from the latest 9Router model catalog check. No
            credentials are exposed.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadProviders()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg text-[#FAFAFA] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#A1A1AA]">Total Providers</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#FAFAFA]">
            {loading ? '—' : providers.length}
          </p>
        </div>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#A1A1AA]">Gateway State</p>
          <p className="text-base font-semibold text-[#06B6D4] pt-1 capitalize">{syncStatus}</p>
        </div>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1 col-span-2 sm:col-span-1">
          <p className="text-xs text-[#A1A1AA]">Last Checked</p>
          <p className="text-xs font-mono text-[#FAFAFA] pt-2">{formatTimestamp(lastCheckedAt)}</p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!loading && providers.length === 0 ? (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 text-sm text-[#A1A1AA]">
          No providers discovered yet. Verify upstream configuration in server secrets.
        </div>
      ) : (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl divide-y divide-[#27272A]">
          {providers.map((provider) => {
            const isOpen = expanded === provider.slug;
            return (
              <div key={provider.slug}>
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : provider.slug)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#1A1A20] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-[#FAFAFA] font-mono">
                      {provider.name}
                    </p>
                    <p className="text-xs text-[#A1A1AA]">
                      {provider.modelCount} available · {provider.activeModelCount} active ·{' '}
                      Checked {formatTimestamp(provider.lastCheckedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <span
                      className={`text-xs capitalize ${
                        provider.connectionStatus === 'connected'
                          ? 'text-[#06B6D4]'
                          : provider.connectionStatus === 'stale'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                      }`}
                    >
                      {provider.connectionStatus}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#A1A1AA] transition-transform ${
                        isOpen ? 'rotate-180 text-[#FAFAFA]' : ''
                      }`}
                    />
                  </div>
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 pt-1 border-t border-[#27272A]/60 space-y-2">
                    <p className="text-xs text-[#A1A1AA]">Available models from {provider.name}:</p>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {provider.availableModels.map((modelId) => (
                        <div
                          key={modelId}
                          className="font-mono text-xs text-[#E4E4E7] bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 truncate"
                        >
                          {modelId}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
