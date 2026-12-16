import { useCallback, useEffect, useState } from 'react';
import {
  Server,
  Eye,
  EyeOff,
  RefreshCw,
  Bell,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface VpsOrderItem {
  id: string;
  orderNumber: string;
  serviceName: string;
  snapshotProductName: string;
  snapshotCpuVcpu: number;
  snapshotRamGb: number;
  snapshotStorageGb: number;
  snapshotIpType: string;
  snapshotTotalPriceIdr: number;
  durationDays: number;
  paymentStatus: string;
  status: string;
  rejectionReason: string | null;
  checkoutUrl: string | null;
  createdAt: string;
}

interface VpsRenewalItem {
  id: string;
  invoiceNumber: string;
  durationDays: number;
  snapshotPriceIdr: number;
  paymentStatus: string;
  status: string;
  newExpiresAt: string | null;
  createdAt: string;
}

interface VpsServiceItem {
  id: string;
  serviceName: string;
  providerName: string;
  ipAddress: string;
  sshPort: number;
  username: string;
  operatingSystem: string;
  status: string;
  customerNote: string | null;
  activatedAt: string;
  expiresAt: string;
  specs: {
    productName: string;
    cpuVcpu: number;
    ramGb: number;
    storageGb: number;
    ipType: string;
    paidAmountIdr: number;
  } | null;
  renewals: VpsRenewalItem[];
}

interface VpsNotificationItem {
  id: string;
  title: string;
  message: string;
  createdAt: string;
}

function formatIdr(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

function getDaysRemaining(expiresAt: string): number {
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function statusBadgeColor(status: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'text-[#06B6D4] border-[#06B6D4]/40 bg-[#06B6D4]/10';
    case 'PAID_PENDING_ACTIVATION':
    case 'PAID_PENDING_ADMIN':
    case 'PROCESSING':
      return 'text-amber-300 border-amber-500/40 bg-amber-500/10';
    case 'REJECTED':
    case 'SUSPENDED':
    case 'EXPIRED':
      return 'text-red-300 border-red-500/40 bg-red-500/10';
    default:
      return 'text-[#A1A1AA] border-[#27272A] bg-[#09090B]';
  }
}

export function MyVpsPanel() {
  const [orders, setOrders] = useState<VpsOrderItem[]>([]);
  const [services, setServices] = useState<VpsServiceItem[]>([]);
  const [notifications, setNotifications] = useState<VpsNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);

  const [revealedCreds, setRevealedCreds] = useState<Record<string, { rootPassword: string; accessNote?: string }>>({});
  const [renewingId, setRenewingId] = useState<string | null>(null);

  const loadMyVps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/vps/my', { credentials: 'include' });
      const data = await res.json();
      if (res.ok) {
        setOrders(data.orders || []);
        setServices(data.services || []);
        setNotifications(data.notifications || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMyVps();
  }, [loadMyVps]);

  const handleToggleCredentials = async (serviceId: string) => {
    if (revealedCreds[serviceId]) {
      setRevealedCreds((prev) => {
        const next = { ...prev };
        delete next[serviceId];
        return next;
      });
      return;
    }
    try {
      const res = await fetch(`/api/vps/services/${encodeURIComponent(serviceId)}/credentials`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal membuka kredensial.');
      setRevealedCreds((prev) => ({ ...prev, [serviceId]: data.credentials }));
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuka kredensial.',
      });
    }
  };

  const handleRenew = async (serviceId: string) => {
    setRenewingId(serviceId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/vps/services/${encodeURIComponent(serviceId)}/renew`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'nexora-web',
        },
        credentials: 'include',
        body: JSON.stringify({ durationMonths: 1 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal membuat invoice perpanjangan.');
      setFeedback({
        type: 'ok',
        message:
          data.paymentNotice ||
          `Invoice perpanjangan ${data.renewal.invoiceNumber} dibuat. Setelah dibayar, admin akan memperpanjang masa aktif secara manual.`,
      });
      await loadMyVps();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat invoice perpanjangan.',
      });
    } finally {
      setRenewingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Server className="w-5 h-5 text-[#8B5CF6]" />
            <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">My VPS</h1>
          </div>
          <p className="text-sm text-[#A1A1AA]">
            Kelola layanan VPS aktif, detail akses terenkripsi, status pesanan, dan perpanjangan manual.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadMyVps()}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs text-[#FAFAFA] bg-[#141418] border border-[#27272A] rounded-lg cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-lg border text-xs ${
            feedback.type === 'ok'
              ? 'bg-[#06B6D4]/10 border-[#06B6D4]/40 text-[#FAFAFA]'
              : 'bg-red-500/10 border-red-500/40 text-red-300'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 text-[#06B6D4]" /> : <AlertCircle className="w-4 h-4" />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Notifications */}
      {notifications.length > 0 && (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#FAFAFA]">
            <Bell className="w-4 h-4 text-[#06B6D4]" />
            <span>Notifikasi Terbaru</span>
          </div>
          <div className="divide-y divide-[#27272A] text-xs">
            {notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="py-2.5 space-y-0.5">
                <p className="font-medium text-[#FAFAFA]">{n.title}</p>
                <p className="text-[#A1A1AA]">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Services */}
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-[#FAFAFA]">Layanan VPS Saya ({services.length})</h2>
        {services.length === 0 ? (
          <div className="bg-[#141418] border border-[#27272A] rounded-xl p-6 text-sm text-[#A1A1AA]">
            Belum ada VPS aktif pada akun Anda.
          </div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-4">
            {services.map((svc) => {
              const cred = revealedCreds[svc.id];
              const daysLeft = getDaysRemaining(svc.expiresAt);
              return (
                <div key={svc.id} className="bg-[#141418] border border-[#27272A] rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#FAFAFA]">{svc.serviceName}</h3>
                      <p className="text-xs text-[#A1A1AA]">
                        {svc.specs?.productName} · {svc.specs?.cpuVcpu} vCPU / {svc.specs?.ramGb} GB / {svc.specs?.storageGb} GB
                      </p>
                    </div>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded border ${statusBadgeColor(svc.status)}`}>
                      {svc.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs bg-[#09090B] border border-[#27272A] rounded-lg p-3.5">
                    <div>
                      <p className="text-[#A1A1AA]">IP Address</p>
                      <p className="font-mono text-[#FAFAFA]">{svc.ipAddress}</p>
                    </div>
                    <div>
                      <p className="text-[#A1A1AA]">Port SSH / RDP</p>
                      <p className="font-mono tabular-nums text-[#FAFAFA]">{svc.sshPort}</p>
                    </div>
                    <div>
                      <p className="text-[#A1A1AA]">Username</p>
                      <p className="font-mono text-[#FAFAFA]">{svc.username}</p>
                    </div>
                    <div>
                      <p className="text-[#A1A1AA]">Sistem Operasi</p>
                      <p className="text-[#FAFAFA] truncate">{svc.operatingSystem}</p>
                    </div>
                  </div>

                  {/* Encrypted Credentials Box */}
                  <div className="bg-[#09090B] border border-[#27272A] rounded-lg p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[#A1A1AA]">Password / Akses (Terenkripsi)</span>
                      <button
                        type="button"
                        onClick={() => void handleToggleCredentials(svc.id)}
                        className="inline-flex items-center gap-1 text-[#06B6D4] cursor-pointer"
                      >
                        {cred ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{cred ? 'Sembunyikan' : 'Tampilkan'}</span>
                      </button>
                    </div>
                    {cred && (
                      <div className="space-y-1">
                        <p className="font-mono text-[#FAFAFA] break-all">{cred.rootPassword}</p>
                        {cred.accessNote && <p className="text-[#A1A1AA]">{cred.accessNote}</p>}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Kedaluwarsa: {new Date(svc.expiresAt).toLocaleDateString('id-ID')} ({daysLeft} hari lagi)
                    </span>
                  </div>

                  {svc.customerNote && (
                    <p className="text-xs text-[#A1A1AA] border-t border-[#27272A] pt-3">
                      Catatan Admin: <span className="text-[#E4E4E7]">{svc.customerNote}</span>
                    </p>
                  )}

                  <div className="pt-2 flex items-center justify-end">
                    <button
                      type="button"
                      disabled={renewingId === svc.id}
                      onClick={() => void handleRenew(svc.id)}
                      className="px-3.5 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {renewingId === svc.id ? 'Membuat Invoice...' : 'Perpanjang VPS'}
                    </button>
                  </div>

                  {svc.renewals && svc.renewals.length > 0 && (
                    <div className="border-t border-[#27272A] pt-3 space-y-1.5 text-[11px]">
                      <p className="text-[#A1A1AA] font-medium">Riwayat Perpanjangan</p>
                      {svc.renewals.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[#E4E4E7]">{r.invoiceNumber}</span>
                          <span className="font-mono tabular-nums text-[#A1A1AA]">{formatIdr(r.snapshotPriceIdr)}</span>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] ${statusBadgeColor(r.status)}`}>
                            {r.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-[#FAFAFA]">Riwayat Pesanan VPS ({orders.length})</h2>
        <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
          {orders.length === 0 ? (
            <p className="p-6 text-sm text-[#A1A1AA]">Belum ada pesanan VPS.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#27272A] text-[11px] text-[#A1A1AA]">
                  <th className="py-3 px-4 font-medium">No. Order</th>
                  <th className="py-3 px-4 font-medium">Paket</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium">Pembayaran</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-xs">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 px-4 font-mono text-[#FAFAFA] whitespace-nowrap">
                      <div>{o.orderNumber}</div>
                      <div className="text-[11px] text-[#A1A1AA] font-sans">{o.serviceName}</div>
                    </td>
                    <td className="py-3 px-4 text-[#E4E4E7] whitespace-nowrap">
                      {o.snapshotProductName} ({o.durationDays} hr)
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA] whitespace-nowrap">
                      {formatIdr(o.snapshotTotalPriceIdr)}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#A1A1AA] whitespace-nowrap">{o.paymentStatus}</td>
                    <td className="py-3 px-4">
                      <span className={`inline-block text-[11px] px-2 py-0.5 rounded border whitespace-nowrap ${statusBadgeColor(o.status)}`}>
                        {o.status}
                      </span>
                      {o.status === 'PAID_PENDING_ACTIVATION' && (
                        <p className="text-[11px] text-amber-200 mt-1">
                          Pembayaran berhasil. Pesanan VPS Anda sedang menunggu aktivasi oleh admin.
                        </p>
                      )}
                      {o.status === 'REJECTED' && o.rejectionReason && (
                        <p className="text-[11px] text-red-300 mt-1">Alasan: {o.rejectionReason}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
