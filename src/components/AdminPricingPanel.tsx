import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Save,
  Search,
  History,
  Pencil,
  X,
  Check,
  AlertCircle,
} from 'lucide-react';
import { ProviderIcon } from './icons/ModelIcons.tsx';
import { stripFreeLabel } from '../utils/modelDisplay.ts';
import type {
  GlobalPricing,
  ModelPricingOverride,
  PriceChangeHistory,
  ResolvedModelPricing,
} from '../types/marketplace.ts';

interface AdminPricingPanelProps {
  onPricingUpdated?: () => void;
}

interface AdminPricingModelRow {
  id: string;
  displayName: string;
  provider: string;
  status: 'active' | 'inactive';
  resolved: ResolvedModelPricing;
}

function formatIdr(val: number | null | undefined): string {
  if (val === null || val === undefined) return '—';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminPricingPanel({ onPricingUpdated }: AdminPricingPanelProps) {
  const [globalPricing, setGlobalPricing] = useState<GlobalPricing | null>(null);
  const [overrides, setOverrides] = useState<ModelPricingOverride[]>([]);
  const [models, setModels] = useState<AdminPricingModelRow[]>([]);
  const [modelsWithoutOverride, setModelsWithoutOverride] = useState<{ id: string; provider: string }[]>([]);
  const [history, setHistory] = useState<PriceChangeHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);

  // Global form state
  const [gInput, setGInput] = useState('600');
  const [gOutput, setGOutput] = useState('600');
  const [gMargin, setGMargin] = useState('0');
  const [gReason, setGReason] = useState('');
  const [savingGlobal, setSavingGlobal] = useState(false);

  // Filter state
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'override' | 'global'>('all');

  // Override edit modal
  const [editing, setEditing] = useState<AdminPricingModelRow | null>(null);
  const [oInput, setOInput] = useState('');
  const [oOutput, setOOutput] = useState('');
  const [oMargin, setOMargin] = useState('0');
  const [oActive, setOActive] = useState(true);
  const [oReason, setOReason] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  const loadPricing = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/pricing', {
        headers: { 'X-Requested-With': 'nexora-web' },
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal memuat konfigurasi tarif.');
      setGlobalPricing(data.globalPricing);
      setGInput(String(data.globalPricing.baseInputPricePer1M));
      setGOutput(String(data.globalPricing.baseOutputPricePer1M));
      setGMargin(String(data.globalPricing.defaultMarginPercent));
      setOverrides(data.overrides || []);
      setModels(data.models || []);
      setModelsWithoutOverride(data.modelsWithoutOverride || []);
      setHistory(data.history || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat tarif admin.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPricing();
  }, [loadPricing]);

  const handleSaveGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGlobal(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/pricing/global', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'nexora-web',
        },
        credentials: 'include',
        body: JSON.stringify({
          baseInputPricePer1M: Number(gInput),
          baseOutputPricePer1M: Number(gOutput),
          defaultMarginPercent: Number(gMargin) || 0,
          reason: gReason.trim() || 'Pembaruan tarif global oleh admin',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal menyimpan tarif global.');
      setGReason('');
      setFeedback({ type: 'ok', message: 'Tarif global berhasil diperbarui.' });
      await loadPricing();
      onPricingUpdated?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan tarif global.',
      });
    } finally {
      setSavingGlobal(false);
    }
  };

  const openEditor = (row: AdminPricingModelRow) => {
    const existing = overrides.find((o) => o.modelId === row.id);
    setEditing(row);
    setOInput(String(existing?.inputPricePer1M ?? row.resolved.inputPricePer1M));
    setOOutput(String(existing?.outputPricePer1M ?? row.resolved.outputPricePer1M));
    setOMargin(String(existing?.marginPercent ?? row.resolved.marginPercent));
    setOActive(existing ? existing.isActive : true);
    setOReason('');
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingOverride(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/pricing/models/${encodeURIComponent(editing.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'nexora-web',
        },
        credentials: 'include',
        body: JSON.stringify({
          inputPricePer1M: Number(oInput),
          outputPricePer1M: Number(oOutput),
          marginPercent: Number(oMargin) || 0,
          isActive: oActive,
          reason: oReason.trim() || 'Pembaruan tarif khusus model',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal menyimpan tarif khusus.');
      setEditing(null);
      setFeedback({ type: 'ok', message: `Tarif khusus untuk ${editing.id} berhasil disimpan.` });
      await loadPricing();
      onPricingUpdated?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan tarif khusus.',
      });
    } finally {
      setSavingOverride(false);
    }
  };

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => {
      if (filterMode === 'override' && m.resolved.source !== 'model_override') return false;
      if (filterMode === 'global' && m.resolved.source !== 'global') return false;
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q)
      );
    });
  }, [models, search, filterMode]);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-lg border text-xs ${
            feedback.type === 'ok'
              ? 'bg-[#06B6D4]/10 border-[#06B6D4]/40 text-[#FAFAFA]'
              : 'bg-red-500/10 border-red-500/40 text-red-300'
          }`}
        >
          {feedback.type === 'ok' ? <Check className="w-4 h-4 text-[#06B6D4]" /> : <AlertCircle className="w-4 h-4" />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Global Pricing Card */}
      <form onSubmit={(e) => void handleSaveGlobal(e)} className="bg-[#141418] border border-[#27272A] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#FAFAFA]">Tarif Global (Fallback)</h2>
            <p className="text-xs text-[#A1A1AA]">
              Berlaku otomatis untuk semua model tanpa tarif khusus aktif ({modelsWithoutOverride.length} model saat ini).
            </p>
          </div>
          {globalPricing && (
            <span className="font-mono text-xs tabular-nums text-[#06B6D4]">
              ≈ {formatIdr(globalPricing.baseInputPricePer1M * 100)} / 100M token
            </span>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="global-in" className="block text-xs text-[#A1A1AA]">
              Input (IDR / 1M token)
            </label>
            <input
              id="global-in"
              type="number"
              min={1}
              value={gInput}
              onChange={(e) => setGInput(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#09090B] border border-[#27272A] focus:border-[#8B5CF6] rounded-lg text-[#FAFAFA] outline-none"
            />
            <p className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
              / 100M: {formatIdr((Number(gInput) || 0) * 100)}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="global-out" className="block text-xs text-[#A1A1AA]">
              Output (IDR / 1M token)
            </label>
            <input
              id="global-out"
              type="number"
              min={1}
              value={gOutput}
              onChange={(e) => setGOutput(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#09090B] border border-[#27272A] focus:border-[#8B5CF6] rounded-lg text-[#FAFAFA] outline-none"
            />
            <p className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
              / 100M: {formatIdr((Number(gOutput) || 0) * 100)}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="global-margin" className="block text-xs text-[#A1A1AA]">
              Margin Default (%)
            </label>
            <input
              id="global-margin"
              type="number"
              min={0}
              max={1000}
              step="0.1"
              value={gMargin}
              onChange={(e) => setGMargin(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#09090B] border border-[#27272A] focus:border-[#8B5CF6] rounded-lg text-[#FAFAFA] outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={gReason}
            onChange={(e) => setGReason(e.target.value)}
            placeholder="Catatan alasan perubahan (opsional)"
            className="flex-1 px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] focus:border-[#8B5CF6] rounded-lg text-[#FAFAFA] outline-none"
          />
          <button
            type="submit"
            disabled={savingGlobal || loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingGlobal ? 'Menyimpan...' : 'Simpan Tarif Global'}</span>
          </button>
        </div>
      </form>

      {/* Per-Model Pricing Overrides */}
      <div className="bg-[#141418] border border-[#27272A] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-base font-semibold text-[#FAFAFA]">Tarif Khusus Per Model</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari model..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
              />
            </div>
            <select
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value as 'all' | 'override' | 'global')}
              className="px-2.5 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
            >
              <option value="all">Semua ({models.length})</option>
              <option value="override">Tarif Khusus ({models.length - modelsWithoutOverride.length})</option>
              <option value="global">Tanpa Override ({modelsWithoutOverride.length})</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#27272A] rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-[#A1A1AA]">
                <th className="py-3 px-4 font-medium">Model</th>
                <th className="py-3 px-4 font-medium">Sumber</th>
                <th className="py-3 px-4 font-medium text-right">Input / 1M</th>
                <th className="py-3 px-4 font-medium text-right">Output / 1M</th>
                <th className="py-3 px-4 font-medium text-right">Margin</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-[#A1A1AA]">
                    Memuat tarif model...
                  </td>
                </tr>
              ) : filteredModels.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-[#A1A1AA]">
                    Tidak ada model yang cocok.
                  </td>
                </tr>
              ) : (
                filteredModels.map((row) => (
                  <tr key={row.id}>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProviderIcon provider={row.provider} size={14} />
                        <div className="min-w-0">
                          <p className="font-mono text-[#FAFAFA] truncate">{stripFreeLabel(row.id)}</p>
                          <p className="text-[11px] text-[#A1A1AA]">{row.provider}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-medium ${
                          row.resolved.source === 'model_override' ? 'text-[#06B6D4]' : 'text-[#A1A1AA]'
                        }`}
                      >
                        {row.resolved.source === 'model_override' ? 'Override Aktif' : 'Global'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA] whitespace-nowrap">
                      {formatIdr(row.resolved.inputPricePer1M)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA] whitespace-nowrap">
                      {formatIdr(row.resolved.outputPricePer1M)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#A1A1AA] whitespace-nowrap">
                      {row.resolved.marginPercent}%
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditor(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[#FAFAFA] bg-[#09090B] border border-[#27272A] hover:border-[#8B5CF6] rounded-lg cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Atur</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Price Change History */}
      <div className="bg-[#141418] border border-[#27272A] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#8B5CF6]" />
          <h2 className="text-base font-semibold text-[#FAFAFA]">Riwayat Perubahan Harga</h2>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-[#A1A1AA]">Belum ada perubahan harga tercatat.</p>
        ) : (
          <div className="overflow-x-auto border border-[#27272A] rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-[#A1A1AA]">
                  <th className="py-2.5 px-4 font-medium">Waktu</th>
                  <th className="py-2.5 px-4 font-medium">Cakupan</th>
                  <th className="py-2.5 px-4 font-medium text-right">Baru (In / Out)</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Alasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-xs">
                {history.slice(0, 30).map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 px-4 text-[#A1A1AA] whitespace-nowrap">{formatDateTime(h.createdAt)}</td>
                    <td className="py-2.5 px-4 font-mono text-[#FAFAFA] whitespace-nowrap">
                      {h.scope === 'global' ? 'GLOBAL' : stripFreeLabel(h.modelId || '')}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#FAFAFA] whitespace-nowrap">
                      {formatIdr(h.newInputPer1M)} / {formatIdr(h.newOutputPer1M)}
                    </td>
                    <td className="py-2.5 px-4 text-[#A1A1AA] whitespace-nowrap">
                      {h.isActive === false ? 'Nonaktif' : 'Aktif'}
                    </td>
                    <td className="py-2.5 px-4 text-[#A1A1AA]">{h.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Override Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <form
            onSubmit={(e) => void handleSaveOverride(e)}
            className="w-full max-w-md bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#FAFAFA]">Atur Tarif Khusus</h3>
                <p className="font-mono text-xs text-[#A1A1AA] truncate">{stripFreeLabel(editing.id)}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs text-[#A1A1AA]">Input / 1M (IDR)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={oInput}
                  onChange={(e) => setOInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[#A1A1AA]">Output / 1M (IDR)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={oOutput}
                  onChange={(e) => setOOutput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs text-[#A1A1AA]">Margin Keuntungan (%)</label>
              <input
                type="number"
                min={0}
                max={1000}
                step="0.1"
                value={oMargin}
                onChange={(e) => setOMargin(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#FAFAFA] cursor-pointer">
              <input
                type="checkbox"
                checked={oActive}
                onChange={(e) => setOActive(e.target.checked)}
                className="accent-[#8B5CF6] w-4 h-4"
              />
              <span>Aktifkan tarif khusus (jika nonaktif, kembali ke tarif global)</span>
            </label>

            <div className="space-y-1">
              <label className="block text-xs text-[#A1A1AA]">Alasan Perubahan (opsional)</label>
              <input
                type="text"
                value={oReason}
                onChange={(e) => setOReason(e.target.value)}
                placeholder="Contoh: Penyesuaian margin model premium"
                className="w-full px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 text-xs text-[#A1A1AA] hover:text-[#FAFAFA] border border-[#27272A] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingOverride}
                className="px-4 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                {savingOverride ? 'Menyimpan...' : 'Simpan Override'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
