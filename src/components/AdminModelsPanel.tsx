import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  Search,
  AlertCircle,
  Check,
  X,
  Pencil,
  Activity,
} from 'lucide-react';
import type { ConfigStatus, GatewayModel, SyncState } from '../types/marketplace.ts';
import { stripFreeLabel } from '../utils/modelDisplay.ts';

interface AdminModelsPanelProps {
  configStatus: ConfigStatus | null;
  onCatalogUpdated?: () => void;
}

interface CatalogSummary {
  totalModels: number;
  activeModels: number;
  inactiveModels: number;
  providers: string[];
}

function formatTime(iso: string | null | undefined): string {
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

function formatIdr(val: number | null | undefined): string {
  if (val === null || val === undefined) return '—';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

function parseNullableNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function AdminModelsPanel({
  configStatus,
  onCatalogUpdated,
}: AdminModelsPanelProps) {
  const [models, setModels] = useState<GatewayModel[]>([]);
  const [summary, setSummary] = useState<CatalogSummary>({
    totalModels: 0,
    activeModels: 0,
    inactiveModels: 0,
    providers: [],
  });
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');

  // Edit pricing state
  const [editingModel, setEditingModel] = useState<GatewayModel | null>(null);
  const [providerInputCost, setProviderInputCost] = useState('');
  const [providerOutputCost, setProviderOutputCost] = useState('');
  const [customerInputPrice, setCustomerInputPrice] = useState('');
  const [customerOutputPrice, setCustomerOutputPrice] = useState('');
  const [profitMargin, setProfitMargin] = useState('');
  const [saving, setSaving] = useState(false);

  const getAuthHeaders = useCallback(async () => {
    return {
      'Content-Type': 'application/json',
      'X-Requested-With': 'nexora-web',
    };
  }, []);

  const loadAdminModels = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/models', { headers, credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || 'Failed to load admin catalog.');
      }
      setModels(data.models || []);
      setSummary(data.summary);
      setSyncState(data.sync);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to fetch admin models.',
      });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void loadAdminModels();
  }, [loadAdminModels]);

  const handleManualSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/sync', { method: 'POST', headers, credentials: 'include' });
      const data = await res.json();
      setSyncState(data.sync);
      setSummary(data.summary);
      if (Array.isArray(data.models)) setModels(data.models);

      if (data.skipped) {
        setFeedback({ type: 'ok', message: 'Sync cooldown active — please wait a few seconds before retrying.' });
      } else if (data.ok) {
        setFeedback({
          type: 'ok',
          message: `Synced ${data.summary.totalModels} models (${data.sync.lastDiff?.added ?? 0} added, ${data.sync.lastDiff?.updated ?? 0} updated, ${data.sync.lastDiff?.deactivated ?? 0} deactivated).`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: data.sync?.lastErrorMessage || 'Synchronization failed.',
        });
      }
      onCatalogUpdated?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Sync request failed.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleCheckConnection = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/gateway/check', { headers, credentials: 'include' });
      const data = await res.json();
      if (data.reachable && !data.errorCode) {
        setFeedback({
          type: 'ok',
          message: `9Router reachable · ${data.modelCount} live models reported.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: data.errorMessage || 'Gateway check failed.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Unable to reach check endpoint.' });
    } finally {
      setChecking(false);
    }
  };

  const handleToggleEnabled = async (model: GatewayModel) => {
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const nextEnabled = model.enabled === false ? true : false;
      const res = await fetch(`/api/admin/models/${encodeURIComponent(model.id)}`, {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Failed to update model.');
      setModels((prev) => prev.map((m) => (m.id === model.id ? data.model : m)));
      setSummary(data.summary);
      onCatalogUpdated?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to toggle model status.',
      });
    }
  };

  const openEditor = (model: GatewayModel) => {
    setEditingModel(model);
    setProviderInputCost(model.providerInputCostPer1M?.toString() ?? '');
    setProviderOutputCost(model.providerOutputCostPer1M?.toString() ?? '');
    setCustomerInputPrice(model.customerInputPricePer1M?.toString() ?? '');
    setCustomerOutputPrice(model.customerOutputPricePer1M?.toString() ?? '');
    setProfitMargin(model.profitMarginPercent?.toString() ?? '');
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModel) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/models/${encodeURIComponent(editingModel.id)}`, {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          providerInputCostPer1M: parseNullableNumber(providerInputCost),
          providerOutputCostPer1M: parseNullableNumber(providerOutputCost),
          customerInputPricePer1M: parseNullableNumber(customerInputPrice),
          customerOutputPricePer1M: parseNullableNumber(customerOutputPrice),
          profitMarginPercent: parseNullableNumber(profitMargin),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Failed to save pricing.');
      setModels((prev) => prev.map((m) => (m.id === editingModel.id ? data.model : m)));
      setEditingModel(null);
      setFeedback({ type: 'ok', message: `Pricing updated for ${editingModel.id}.` });
      onCatalogUpdated?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save pricing.',
      });
    } finally {
      setSaving(false);
    }
  };

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return models.filter((m) => {
      const provider = m.provider || m.owned_by || 'upstream';
      if (providerFilter !== 'all' && provider !== providerFilter) return false;
      if (!q) return true;
      return m.id.toLowerCase().includes(q) || provider.toLowerCase().includes(q);
    });
  }, [models, searchQuery, providerFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">
            Admin Model Management
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Synchronize live 9Router models, toggle availability, and manage provider costs
            separately from customer selling prices. Auto-sync runs every 30 minutes.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckConnection()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg text-[#FAFAFA] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{checking ? 'Checking...' : 'Check Gateway'}</span>
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleManualSync()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Synchronize Models'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#A1A1AA]">Total Models</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#FAFAFA]">
            {loading ? '—' : summary.totalModels}
          </p>
        </div>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#A1A1AA]">Active Models</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#06B6D4]">
            {loading ? '—' : summary.activeModels}
          </p>
        </div>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#A1A1AA]">Inactive Models</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#A1A1AA]">
            {loading ? '—' : summary.inactiveModels}
          </p>
        </div>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#A1A1AA]">Last Synchronization</p>
          <p className="text-xs font-mono text-[#FAFAFA] pt-1">
            {formatTime(syncState?.lastSyncedAt)}
          </p>
          <p className="text-[11px] text-[#A1A1AA] capitalize">
            Status: {syncState?.status || 'idle'}
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-xs ${
            feedback.type === 'ok'
              ? 'bg-[#06B6D4]/10 border-[#06B6D4]/25 text-[#A5F3FC]'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? (
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Search & Provider Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search models..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#141418] border border-[#27272A] rounded-lg text-[#FAFAFA] placeholder:text-[#A1A1AA]/70 focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#141418] border border-[#27272A] rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setProviderFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              providerFilter === 'all' ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'
            }`}
          >
            All
          </button>
          {summary.providers.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProviderFilter(p)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                providerFilter === p ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Admin Table */}
      <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
              <th className="py-3 px-4 font-medium">Model ID</th>
              <th className="py-3 px-4 font-medium">Provider</th>
              <th className="py-3 px-4 font-medium text-right">Provider In/Out</th>
              <th className="py-3 px-4 font-medium text-right">Sell In/Out</th>
              <th className="py-3 px-4 font-medium text-right">Margin</th>
              <th className="py-3 px-4 font-medium">State</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#27272A] text-xs sm:text-sm">
            {filteredModels.map((model) => (
              <tr key={model.id} className="hover:bg-[#1A1A20] transition-colors">
                <td className="py-3 px-4 font-mono text-xs text-[#FAFAFA] whitespace-nowrap">
                  {stripFreeLabel(model.id)}
                </td>
                <td className="py-3 px-4 text-[#A1A1AA] whitespace-nowrap">
                  {model.provider || model.owned_by}
                </td>
                <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-[#A1A1AA] whitespace-nowrap">
                  {formatIdr(model.providerInputCostPer1M)} / {formatIdr(model.providerOutputCostPer1M)}
                </td>
                <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-[#FAFAFA] whitespace-nowrap">
                  {formatIdr(model.customerInputPricePer1M)} / {formatIdr(model.customerOutputPricePer1M)}
                </td>
                <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-[#A1A1AA] whitespace-nowrap">
                  {model.profitMarginPercent !== null && model.profitMarginPercent !== undefined
                    ? `${model.profitMarginPercent}%`
                    : '—'}
                </td>
                <td className="py-3 px-4 text-xs whitespace-nowrap">
                  <span className={model.status === 'active' ? 'text-[#06B6D4]' : 'text-[#A1A1AA]'}>
                    {model.status === 'active' ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditor(model)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#09090B] hover:bg-[#27272A] border border-[#27272A] rounded-md text-[#FAFAFA] cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Price</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleEnabled(model)}
                      className="px-2.5 py-1.5 text-xs bg-[#09090B] hover:bg-[#27272A] border border-[#27272A] rounded-md text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                    >
                      {model.enabled === false ? 'Enable' : 'Disable'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Infrastructure Readiness Note */}
      <div className="grid sm:grid-cols-3 gap-4 text-xs">
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-[#A1A1AA]">Upstream Secrets</p>
          <p className="text-[#FAFAFA] font-medium">
            {configStatus?.gatewayConfigured ? 'Configured on server' : 'Incomplete'}
          </p>
        </div>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-[#A1A1AA]">Payment Gateway</p>
          <p className="text-[#FAFAFA] font-medium">
            {configStatus?.paymentConfigured ? 'Configured' : 'Pending Phase 5'}
          </p>
        </div>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-4 space-y-1">
          <p className="text-[#A1A1AA]">PostgreSQL VPS Migrations</p>
          <p className="text-[#FAFAFA] font-medium">
            {configStatus?.postgresConfigured ? 'Connected' : '001 & 002 SQL ready'}
          </p>
        </div>
      </div>

      {/* Pricing Editor Modal */}
      {editingModel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSavePricing}
            className="relative w-full max-w-lg bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-5"
          >
            <button
              type="button"
              onClick={() => setEditingModel(null)}
              aria-label="Close pricing editor"
              className="absolute top-4 right-4 p-2 text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">
                Configure Pricing
              </h2>
              <p className="font-mono text-xs text-[#06B6D4]">{stripFreeLabel(editingModel.id)}</p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="text-[#A1A1AA]">Provider Input Cost (IDR / 1M)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={providerInputCost}
                  onChange={(e) => setProviderInputCost(e.target.value)}
                  placeholder="Unset"
                  className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="text-[#A1A1AA]">Provider Output Cost (IDR / 1M)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={providerOutputCost}
                  onChange={(e) => setProviderOutputCost(e.target.value)}
                  placeholder="Unset"
                  className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="text-[#FAFAFA]">Customer Input Price (IDR / 1M)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={customerInputPrice}
                  onChange={(e) => setCustomerInputPrice(e.target.value)}
                  placeholder="Unset"
                  className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="text-[#FAFAFA]">Customer Output Price (IDR / 1M)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={customerOutputPrice}
                  onChange={(e) => setCustomerOutputPrice(e.target.value)}
                  placeholder="Unset"
                  className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
                />
              </label>
            </div>

            <label className="block space-y-1.5 text-xs">
              <span className="text-[#A1A1AA]">Profit Margin (%)</span>
              <input
                type="number"
                min="0"
                max="1000"
                step="any"
                value={profitMargin}
                onChange={(e) => setProfitMargin(e.target.value)}
                placeholder="Unset"
                className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
              />
            </label>

            <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
              Provider cost and customer selling price are stored strictly independently.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingModel(null)}
                className="px-4 py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] border border-[#27272A] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white rounded-lg cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Pricing'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
