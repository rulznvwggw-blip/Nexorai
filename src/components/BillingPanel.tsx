import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';

interface DepositItem {
  id: string;
  invoiceNumber: string;
  paykitaOrderId: string | null;
  baseAmount: number;
  payAmount: number | null;
  status: 'pending' | 'paid' | 'expired' | 'cancelled' | 'failed';
  qrisString: string | null;
  checkoutUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

const PRESET_AMOUNTS = [10000, 20000, 25000, 50000, 100000, 200000];

function formatIdr(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

export function BillingPanel({ balanceIdr, onBalanceChanged }: { balanceIdr: number; onBalanceChanged: () => void }) {
  const [deposits, setDeposits] = useState<DepositItem[]>([]);
  const [paymentConfigured, setPaymentConfigured] = useState(false);
  const [minDeposit, setMinDeposit] = useState(10000);
  const [selectedAmount, setSelectedAmount] = useState<number>(20000);
  const [customAmount, setCustomAmount] = useState('');
  const [activeDeposit, setActiveDeposit] = useState<DepositItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDeposits = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/deposits', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) return;
      setDeposits(data.deposits || []);
      setPaymentConfigured(Boolean(data.paymentConfigured));
      if (typeof data.minimumDepositIdr === 'number') setMinDeposit(data.minimumDepositIdr);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void loadDeposits();
  }, [loadDeposits]);

  const handleCreateDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const amount = customAmount.trim() ? Math.trunc(Number(customAmount)) : selectedAmount;
    if (!Number.isFinite(amount) || amount < minDeposit) {
      setError(`Minimum deposit is ${formatIdr(minDeposit)}.`);
      return;
    }

    setCreating(true);
    try {
      const res = await fetch('/api/dashboard/deposits', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
        body: JSON.stringify({ amount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Unable to create deposit order.');
      setActiveDeposit(data.deposit);
      await loadDeposits();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create PayKita order.');
    } finally {
      setCreating(false);
    }
  };

  const handleReconcile = async (depositId: string) => {
    setReconciling(true);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/deposits/${encodeURIComponent(depositId)}?reconcile=1`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Reconciliation failed.');
      setActiveDeposit(data.deposit);
      await loadDeposits();
      onBalanceChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check status.');
    } finally {
      setReconciling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">Billing &amp; PayKita Deposit</h1>
        <p className="text-sm text-[#A1A1AA]">
          Prepaid IDR balance verified strictly via PayKita webhook signatures and order reconciliation.
        </p>
      </div>

      <div className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-1.5">
        <p className="text-xs text-[#A1A1AA]">Available Balance</p>
        <p className="font-mono text-3xl font-semibold tabular-nums text-[#FAFAFA]">
          {formatIdr(balanceIdr)}
        </p>
      </div>

      {!paymentConfigured && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            PayKita live credentials (<code className="font-mono">PAYKITA_API_KEY</code> and{' '}
            <code className="font-mono">PAYKITA_WEBHOOK_SECRET</code>) are not configured on the
            server yet. No mock QRIS codes are generated.
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleCreateDeposit} className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-5">
        <h2 className="text-base font-semibold text-[#FAFAFA]">Select Deposit Amount</h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {PRESET_AMOUNTS.map((amt) => {
            const active = !customAmount.trim() && selectedAmount === amt;
            return (
              <button
                key={amt}
                type="button"
                onClick={() => {
                  setSelectedAmount(amt);
                  setCustomAmount('');
                }}
                className={`py-2.5 px-3 text-sm font-mono tabular-nums rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#FAFAFA]'
                    : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {formatIdr(amt)}
              </button>
            );
          })}
        </div>

        <label className="block space-y-1.5 text-xs max-w-xs">
          <span className="text-[#A1A1AA]">Custom Amount (Min {formatIdr(minDeposit)})</span>
          <input
            type="number"
            min={minDeposit}
            step="1000"
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)}
            placeholder="e.g. 75000"
            className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
          />
        </label>

        <button
          type="submit"
          disabled={creating}
          className="px-5 py-2.5 text-sm font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white rounded-lg cursor-pointer"
        >
          {creating ? 'Creating PayKita Order...' : 'Create QRIS Invoice'}
        </button>
      </form>

      {activeDeposit && (
        <div className="bg-[#141418] border border-[#06B6D4]/40 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-mono text-xs text-[#06B6D4]">{activeDeposit.invoiceNumber}</p>
              <h3 className="text-base font-semibold text-[#FAFAFA]">
                Pay {formatIdr(activeDeposit.payAmount ?? activeDeposit.baseAmount)}
              </h3>
            </div>
            <button
              type="button"
              disabled={reconciling}
              onClick={() => void handleReconcile(activeDeposit.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reconciling ? 'animate-spin' : ''}`} />
              <span>Verify Status</span>
            </button>
          </div>
          <p className="text-xs text-[#A1A1AA]">
            Deposit amount: {formatIdr(activeDeposit.baseAmount)} · Status:{' '}
            <span className="text-[#FAFAFA] uppercase">{activeDeposit.status}</span>
          </p>
          {activeDeposit.checkoutUrl && (
            <a
              href={activeDeposit.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#06B6D4] text-[#09090B] rounded-lg"
            >
              <span>Open PayKita Checkout</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {activeDeposit.qrisString && (
            <pre className="p-3 bg-[#09090B] border border-[#27272A] rounded-lg font-mono text-[11px] text-[#E4E4E7] overflow-x-auto">
              {activeDeposit.qrisString}
            </pre>
          )}
        </div>
      )}

      <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#27272A]">
          <h2 className="text-sm font-semibold text-[#FAFAFA]">Deposit Invoices</h2>
        </div>
        {deposits.length === 0 ? (
          <div className="p-6 text-sm text-[#A1A1AA]">No deposit invoices yet.</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 font-medium">Invoice</th>
                <th className="py-3 px-4 font-medium text-right">Base</th>
                <th className="py-3 px-4 font-medium text-right">Pay Amount</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-sm">
              {deposits.map((dep) => (
                <tr key={dep.id}>
                  <td className="py-3 px-4 font-mono text-xs text-[#FAFAFA]">{dep.invoiceNumber}</td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-[#A1A1AA]">
                    {formatIdr(dep.baseAmount)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-[#FAFAFA]">
                    {dep.payAmount ? formatIdr(dep.payAmount) : '—'}
                  </td>
                  <td className="py-3 px-4 text-xs capitalize text-[#06B6D4]">{dep.status}</td>
                  <td className="py-3 px-4 text-right">
                    {dep.status === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => void handleReconcile(dep.id)}
                        className="text-xs text-[#8B5CF6] hover:underline cursor-pointer"
                      >
                        Check
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveDeposit(dep)}
                        className="text-xs text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
