import { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  ArrowRightLeft,
  Info,
  Check,
  Search,
  Trophy,
  RefreshCw,
} from 'lucide-react';
import { ProviderIcon, ModelIcon } from './icons/ModelIcons.tsx';
import { stripFreeLabel } from '../utils/modelDisplay.ts';
import type {
  CalculatorMode,
  GatewayModel,
  ModelsApiResponse,
  TokenEstimateResult,
} from '../types/marketplace.ts';

interface TokenCalculatorPanelProps {
  modelsData: ModelsApiResponse | null;
  modelsLoading: boolean;
  onRefreshModels: () => void;
  currentBalanceIdr?: number | null;
}

const BUDGET_PRESETS = [
  { label: 'Rp1.000', value: 1000 },
  { label: 'Rp6.000', value: 6000 },
  { label: 'Rp30.000', value: 30000 },
  { label: 'Rp60.000', value: 60000 },
];

function formatIdr(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatTokens(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatTokensShort(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function TokenCalculatorPanel({
  modelsData,
  modelsLoading,
  onRefreshModels,
  currentBalanceIdr = null,
}: TokenCalculatorPanelProps) {
  const models = useMemo(() => modelsData?.models ?? [], [modelsData]);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [budgetRaw, setBudgetRaw] = useState<string>('60000');
  const [mode, setMode] = useState<CalculatorMode>('input');
  const [inputSharePercent, setInputSharePercent] = useState<number>(70);

  const [estimate, setEstimate] = useState<TokenEstimateResult | null>(null);
  const [serverBalanceIdr, setServerBalanceIdr] = useState<number | null>(currentBalanceIdr);
  const [estimating, setEstimating] = useState(false);
  const [estimateError, setEstimateError] = useState<string | null>(null);

  // Compare mode
  const [compareSearch, setCompareSearch] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparisons, setComparisons] = useState<TokenEstimateResult[]>([]);
  const [bestValueModelId, setBestValueModelId] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  const budgetIdr = useMemo(() => {
    const parsed = Number(budgetRaw.replace(/[^\d]/g, ''));
    return Number.isFinite(parsed) && parsed >= 0 ? Math.min(1_000_000_000, Math.trunc(parsed)) : 0;
  }, [budgetRaw]);

  useEffect(() => {
    setServerBalanceIdr(currentBalanceIdr);
  }, [currentBalanceIdr]);

  // Pick first real 9Router model once loaded
  useEffect(() => {
    if (!selectedModelId && models.length > 0) {
      setSelectedModelId(models[0].id);
    }
    if (compareIds.length === 0 && models.length > 0) {
      setCompareIds(models.slice(0, Math.min(4, models.length)).map((m) => m.id));
    }
  }, [models, selectedModelId, compareIds.length]);

  const selectedModel: GatewayModel | undefined = useMemo(
    () => models.find((m) => m.id === selectedModelId),
    [models, selectedModelId]
  );

  // Real-time server-verified estimate
  useEffect(() => {
    if (!selectedModelId) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setEstimating(true);
      setEstimateError(null);
      try {
        const res = await fetch('/api/calculator/estimate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'nexora-web',
          },
          credentials: 'include',
          body: JSON.stringify({
            modelId: selectedModelId,
            budgetIdr,
            mode,
            inputSharePercent: mode === 'mixed' ? inputSharePercent : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || 'Gagal menghitung estimasi token.');
        }
        if (!cancelled) {
          setEstimate(data.estimate as TokenEstimateResult);
          if (typeof data.currentBalanceIdr === 'number') {
            setServerBalanceIdr(data.currentBalanceIdr);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setEstimateError(err instanceof Error ? err.message : 'Gagal menghitung estimasi.');
        }
      } finally {
        if (!cancelled) setEstimating(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedModelId, budgetIdr, mode, inputSharePercent]);

  // Real-time server-verified model comparison
  useEffect(() => {
    if (compareIds.length === 0) {
      setComparisons([]);
      setBestValueModelId(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setComparing(true);
      setCompareError(null);
      try {
        const res = await fetch('/api/calculator/compare', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'nexora-web',
          },
          credentials: 'include',
          body: JSON.stringify({
            modelIds: compareIds,
            budgetIdr,
            mode,
            inputSharePercent: mode === 'mixed' ? inputSharePercent : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || 'Gagal membandingkan model.');
        }
        if (!cancelled) {
          setComparisons((data.comparisons || []) as TokenEstimateResult[]);
          setBestValueModelId(data.bestValueModelId ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setCompareError(err instanceof Error ? err.message : 'Gagal membandingkan model.');
        }
      } finally {
        if (!cancelled) setComparing(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [compareIds, budgetIdr, mode, inputSharePercent]);

  const toggleCompareModel = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 8) return prev;
      return [...prev, id];
    });
  };

  const filteredCompareCandidates = useMemo(() => {
    const q = compareSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        (m.displayName || '').toLowerCase().includes(q) ||
        (m.provider || '').toLowerCase().includes(q)
    );
  }, [models, compareSearch]);

  const displayBalance = serverBalanceIdr;
  const remainingSimulated =
    typeof displayBalance === 'number' && estimate
      ? displayBalance - estimate.estimatedTotalCostIdr
      : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-[#8B5CF6] shrink-0" />
            <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">
              Token Calculator
            </h1>
          </div>
          <p className="text-sm text-[#A1A1AA]">
            Hitung estimasi jumlah token berdasarkan tarif aktif database (default Rp60.000 / 100 juta token).
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshModels}
          disabled={modelsLoading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#FAFAFA] bg-[#141418] border border-[#27272A] hover:border-[#8B5CF6]/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${modelsLoading ? 'animate-spin' : ''}`} />
          <span>Sinkronkan Model</span>
        </button>
      </div>

      {/* Simulation Notice */}
      <div className="flex items-start gap-3 px-4 py-3 bg-[#141418] border border-[#27272A] rounded-xl text-xs text-[#A1A1AA]">
        <Info className="w-4 h-4 text-[#06B6D4] shrink-0 mt-0.5" />
        <p>
          Kalkulator ini hanya <span className="text-[#FAFAFA] font-medium">simulasi real-time</span> dari backend dan{' '}
          <span className="text-[#FAFAFA] font-medium">tidak memotong saldo</span> akun Anda. Billing aktual tetap mengikuti pemakaian token nyata dari gateway 9Router.
        </p>
      </div>

      {models.length === 0 ? (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 text-center space-y-2">
          <p className="text-sm text-[#FAFAFA] font-medium">
            {modelsLoading ? 'Memuat daftar model 9Router...' : 'Belum ada model aktif dari gateway 9Router.'}
          </p>
          <p className="text-xs text-[#A1A1AA]">
            Pastikan integrasi 9Router telah tersinkronisasi agar kalkulator menggunakan model nyata.
          </p>
        </div>
      ) : (
        <>
          {/* Main Calculator Grid */}
          <div className="grid lg:grid-cols-12 gap-6">
            {/* Controls Column */}
            <div className="lg:col-span-6 bg-[#141418] border border-[#27272A] rounded-xl p-5 sm:p-6 space-y-6">
              {/* Model selector */}
              <div className="space-y-2">
                <label htmlFor="calc-model" className="block text-xs font-medium text-[#A1A1AA]">
                  Pilih Model AI
                </label>
                <select
                  id="calc-model"
                  value={selectedModelId}
                  onChange={(e) => setSelectedModelId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-[#27272A] focus:border-[#8B5CF6] rounded-lg text-[#FAFAFA] outline-none font-mono"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {stripFreeLabel(m.id)} ({m.provider || 'gateway'})
                    </option>
                  ))}
                </select>
                {selectedModel && (
                  <div className="flex items-center justify-between gap-3 pt-1.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProviderIcon provider={selectedModel.provider || 'gateway'} size={16} />
                      <ModelIcon model={selectedModel} size={15} />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#FAFAFA] truncate">
                          {stripFreeLabel(selectedModel.displayName || selectedModel.id)}
                        </p>
                        <p className="text-[11px] text-[#A1A1AA]">
                          Provider: {selectedModel.provider || 'gateway'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                        estimate?.pricing.source === 'model_override'
                          ? 'text-[#06B6D4] border-[#06B6D4]/40 bg-[#06B6D4]/10'
                          : 'text-[#A1A1AA] border-[#27272A] bg-[#09090B]'
                      }`}
                    >
                      {estimate?.pricing.source === 'model_override' ? 'Tarif Khusus' : 'Tarif Global'}
                    </span>
                  </div>
                )}
              </div>

              {/* Budget input */}
              <div className="space-y-2.5">
                <label htmlFor="calc-budget" className="block text-xs font-medium text-[#A1A1AA]">
                  Budget / Nominal Saldo (IDR)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#A1A1AA] font-mono">
                    Rp
                  </span>
                  <input
                    id="calc-budget"
                    type="text"
                    inputMode="numeric"
                    value={budgetRaw}
                    onChange={(e) => setBudgetRaw(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="60000"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-mono tabular-nums bg-[#09090B] border border-[#27272A] focus:border-[#8B5CF6] rounded-lg text-[#FAFAFA] outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {BUDGET_PRESETS.map((preset) => {
                    const active = budgetIdr === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setBudgetRaw(String(preset.value))}
                        className={`px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
                            : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mode Selector */}
              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-[#A1A1AA]">
                  Mode Perhitungan
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'input', label: 'Input Token' },
                      { id: 'output', label: 'Output Token' },
                      { id: 'mixed', label: 'Campuran' },
                    ] as const
                  ).map((item) => {
                    const active = mode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMode(item.id)}
                        className={`py-2 px-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
                            : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {mode === 'mixed' && (
                  <div className="pt-3 space-y-2 bg-[#09090B] border border-[#27272A] rounded-lg p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#A1A1AA]">Proporsi Input / Output</span>
                      <span className="font-mono tabular-nums text-[#FAFAFA]">
                        {inputSharePercent}% / {100 - inputSharePercent}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={inputSharePercent}
                      onChange={(e) => setInputSharePercent(Number(e.target.value))}
                      className="w-full accent-[#8B5CF6] cursor-pointer"
                      aria-label="Persentase token input"
                    />
                    <div className="flex justify-between text-[11px] text-[#A1A1AA] font-mono tabular-nums">
                      <span>Input: {formatIdr(Math.floor((budgetIdr * inputSharePercent) / 100))}</span>
                      <span>Output: {formatIdr(budgetIdr - Math.floor((budgetIdr * inputSharePercent) / 100))}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Result Column */}
            <div className="lg:col-span-6 bg-[#141418] border border-[#27272A] rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#A1A1AA]">Hasil Estimasi Token</span>
                  {estimating && (
                    <span className="text-[11px] text-[#06B6D4]">Menghitung...</span>
                  )}
                </div>

                {estimateError ? (
                  <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                    {estimateError}
                  </div>
                ) : estimate ? (
                  <>
                    <div className="space-y-1">
                      <p className="font-mono text-3xl sm:text-4xl font-semibold tabular-nums text-[#FAFAFA] tracking-tight">
                        {formatTokens(estimate.estimatedTotalTokens)}
                      </p>
                      <p className="text-xs text-[#A1A1AA]">
                        Total estimasi token ({formatTokensShort(estimate.estimatedTotalTokens)}) untuk budget{' '}
                        <span className="font-mono tabular-nums text-[#FAFAFA]">{formatIdr(estimate.budgetIdr)}</span>
                      </p>
                    </div>

                    {/* Input / Output Breakdown */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-[#09090B] border border-[#27272A] rounded-lg p-3.5 space-y-1">
                        <p className="text-[11px] text-[#A1A1AA]">Input Tokens ({estimate.inputSharePercent}%)</p>
                        <p className="font-mono text-sm sm:text-base font-semibold tabular-nums text-[#FAFAFA]">
                          {formatTokens(estimate.estimatedInputTokens)}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-[#06B6D4]">
                          {formatIdr(estimate.pricing.inputPricePer1M)} / 1M
                        </p>
                      </div>
                      <div className="bg-[#09090B] border border-[#27272A] rounded-lg p-3.5 space-y-1">
                        <p className="text-[11px] text-[#A1A1AA]">Output Tokens ({estimate.outputSharePercent}%)</p>
                        <p className="font-mono text-sm sm:text-base font-semibold tabular-nums text-[#FAFAFA]">
                          {formatTokens(estimate.estimatedOutputTokens)}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-[#8B5CF6]">
                          {formatIdr(estimate.pricing.outputPricePer1M)} / 1M
                        </p>
                      </div>
                    </div>

                    {/* Balance Summary */}
                    <div className="border-t border-[#27272A] pt-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[#A1A1AA]">Estimasi Biaya Total</span>
                        <span className="font-mono tabular-nums text-[#FAFAFA] font-medium">
                          {formatIdr(estimate.estimatedTotalCostIdr)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#A1A1AA]">Saldo Saat Ini</span>
                        <span className="font-mono tabular-nums text-[#FAFAFA]">
                          {typeof displayBalance === 'number' ? formatIdr(displayBalance) : '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#A1A1AA]">Sisa Saldo (Simulasi)</span>
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            remainingSimulated === null
                              ? 'text-[#A1A1AA]'
                              : remainingSimulated < 0
                                ? 'text-amber-400'
                                : 'text-[#06B6D4]'
                          }`}
                        >
                          {remainingSimulated === null ? '—' : formatIdr(remainingSimulated)}
                        </span>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>

              {estimate && (
                <div className="text-[11px] text-[#A1A1AA] border-t border-[#27272A] pt-3 flex items-center justify-between gap-2">
                  <span>
                    Tarif per 100 juta token: {formatIdr(estimate.pricing.inputPricePer1M * 100)} (in) /{' '}
                    {formatIdr(estimate.pricing.outputPricePer1M * 100)} (out)
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Compare Models Section */}
          <div className="bg-[#141418] border border-[#27272A] rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[#06B6D4] shrink-0" />
                <h2 className="text-base font-semibold text-[#FAFAFA]">
                  Bandingkan Model ({compareIds.length}/8)
                </h2>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={compareSearch}
                  onChange={(e) => setCompareSearch(e.target.value)}
                  placeholder="Cari model..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] focus:border-[#8B5CF6] rounded-lg text-[#FAFAFA] outline-none"
                />
              </div>
            </div>

            {/* Candidate Toggle Chips */}
            <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto pr-1">
              {filteredCompareCandidates.map((m) => {
                const selected = compareIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleCompareModel(m.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
                        : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3 text-[#8B5CF6]" />}
                    <span className="truncate max-w-[180px]">{stripFreeLabel(m.id)}</span>
                  </button>
                );
              })}
            </div>

            {compareError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {compareError}
              </div>
            )}

            <div className="overflow-x-auto border border-[#27272A] rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-[#A1A1AA]">
                    <th className="py-3 px-4 font-medium">Model</th>
                    <th className="py-3 px-4 font-medium">Sumber Tarif</th>
                    <th className="py-3 px-4 font-medium text-right">Tarif / 1M (In / Out)</th>
                    <th className="py-3 px-4 font-medium text-right">Estimasi Token</th>
                    <th className="py-3 px-4 font-medium text-right">Estimasi Biaya</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A] text-xs">
                  {comparing && comparisons.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 px-4 text-center text-[#A1A1AA]">
                        Membandingkan model...
                      </td>
                    </tr>
                  ) : comparisons.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 px-4 text-center text-[#A1A1AA]">
                        Pilih minimal 1 model untuk dibandingkan.
                      </td>
                    </tr>
                  ) : (
                    comparisons.map((row) => {
                      const isBest = comparisons.length > 1 && row.modelId === bestValueModelId;
                      return (
                        <tr
                          key={row.modelId}
                          className={isBest ? 'bg-[#06B6D4]/5' : ''}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ProviderIcon provider={row.provider} size={14} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[#FAFAFA] truncate">{stripFreeLabel(row.modelId)}</span>
                                  {isBest && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#06B6D4] whitespace-nowrap">
                                      <Trophy className="w-3 h-3" />
                                      Paling Hemat
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-[#A1A1AA]">{row.provider}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[#A1A1AA] whitespace-nowrap">
                            {row.pricing.source === 'model_override' ? (
                              <span className="text-[#06B6D4]">Khusus</span>
                            ) : (
                              'Global'
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#A1A1AA] whitespace-nowrap">
                            {formatIdr(row.pricing.inputPricePer1M)} / {formatIdr(row.pricing.outputPricePer1M)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA] font-medium whitespace-nowrap">
                            {formatTokens(row.estimatedTotalTokens)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#A1A1AA] whitespace-nowrap">
                            {formatIdr(row.estimatedTotalCostIdr)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
