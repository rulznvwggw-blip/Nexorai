import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Plus,
  Pencil,
  X,
  RefreshCw,
} from 'lucide-react';

interface AdminVpsProduct {
  id: string;
  categorySlug: string;
  name: string;
  cpuVcpu: number;
  ramGb: number;
  storageGb: number;
  ipType: string;
  bandwidthInfo: string;
  osOptions: string[];
  windowsVersion: string | null;
  location: string | null;
  providerName: string | null;
  baseCostIdr: number;
  ipAddonCostIdr: number;
  markupIdr: number;
  sellPriceIdr: number;
  durationDays: number;
  stockCount: number | null;
  badge: 'POPULER' | 'HEMAT' | null;
  isActive: boolean;
}

interface AdminVpsOrder {
  id: string;
  orderNumber: string;
  serviceName: string;
  requestedOs: string;
  requestedUsername: string;
  snapshotProductName: string;
  snapshotCategorySlug: string;
  snapshotTotalPriceIdr: number;
  durationDays: number;
  paymentStatus: string;
  status: string;
  adminInternalNote: string | null;
  rejectionReason: string | null;
  customer: { email: string; displayName: string } | null;
  createdAt: string;
}

interface AdminVpsRenewal {
  id: string;
  serviceId: string;
  invoiceNumber: string;
  durationDays: number;
  snapshotPriceIdr: number;
  paymentStatus: string;
  status: string;
  previousExpiresAt: string;
  newExpiresAt: string | null;
  customer: { email: string; displayName: string } | null;
}

interface AdminLogEntry {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
}

function formatIdr(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function AdminVpsPanel() {
  const [subTab, setSubTab] = useState<'orders' | 'products' | 'renewals' | 'logs'>('orders');
  const [products, setProducts] = useState<AdminVpsProduct[]>([]);
  const [orders, setOrders] = useState<AdminVpsOrder[]>([]);
  const [renewals, setRenewals] = useState<AdminVpsRenewal[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);

  // Activation Modal
  const [activatingOrder, setActivatingOrder] = useState<AdminVpsOrder | null>(null);
  const [actProvider, setActProvider] = useState('');
  const [actVpsId, setActVpsId] = useState('');
  const [actIp, setActIp] = useState('');
  const [actPort, setActPort] = useState('22');
  const [actUser, setActUser] = useState('root');
  const [actPass, setActPass] = useState('');
  const [actOs, setActOs] = useState('');
  const [actExpires, setActExpires] = useState('');
  const [actNote, setActNote] = useState('');
  const [activating, setActivating] = useState(false);

  // Product Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [pCategory, setPCategory] = useState<'nat' | 'dedicated-ip' | 'windows-rdp'>('windows-rdp');
  const [pName, setPName] = useState('');
  const [pCpu, setPCpu] = useState('2');
  const [pRam, setPRam] = useState('4');
  const [pSsd, setPSsd] = useState('40');
  const [pIpType, setPIpType] = useState('Windows RDP');
  const [pBandwidth, setPBandwidth] = useState('Sesuai kebijakan provider');
  const [pOsText, setPOsText] = useState('Windows Server 2022');
  const [pWinVer, setPWinVer] = useState('');
  const [pLocation, setPLocation] = useState('');
  const [pProvider, setPProvider] = useState('');
  const [pBaseCost, setPBaseCost] = useState('0');
  const [pIpAddon, setPIpAddon] = useState('0');
  const [pMarkup, setPMarkup] = useState('7000');
  const [pStock, setPStock] = useState('');
  const [pBadge, setPBadge] = useState<'' | 'POPULER' | 'HEMAT'>('');
  const [pActive, setPActive] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/vps/overview', {
        headers: { 'X-Requested-With': 'nexora-web' },
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok) {
        setProducts(data.products || []);
        setOrders(data.orders || []);
        setRenewals(data.renewals || []);
        setAdminLogs(data.adminLogs || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openActivateModal = (order: AdminVpsOrder) => {
    const exp = new Date(Date.now() + order.durationDays * 86400_000).toISOString().slice(0, 10);
    setActivatingOrder(order);
    setActProvider('');
    setActVpsId('');
    setActIp('');
    setActPort(order.snapshotCategorySlug === 'windows-rdp' ? '3389' : '22');
    setActUser(order.requestedUsername || 'root');
    setActPass('');
    setActOs(order.requestedOs || '');
    setActExpires(exp);
    setActNote('');
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activatingOrder) return;
    setActivating(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/vps/orders/${encodeURIComponent(activatingOrder.id)}/activate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'nexora-web',
        },
        credentials: 'include',
        body: JSON.stringify({
          providerName: actProvider,
          providerVpsId: actVpsId,
          ipAddress: actIp,
          sshPort: Number(actPort),
          username: actUser,
          rootPassword: actPass,
          operatingSystem: actOs,
          expiresAt: new Date(actExpires).toISOString(),
          customerNote: actNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal mengaktifkan VPS.');
      setActivatingOrder(null);
      setFeedback({ type: 'ok', message: `VPS ${activatingOrder.orderNumber} berhasil diaktifkan secara manual.` });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Gagal aktivasi.' });
    } finally {
      setActivating(false);
    }
  };

  const handleRejectOrder = async (orderId: string) => {
    const reason = window.prompt('Masukkan alasan penolakan pesanan VPS:');
    if (!reason) return;
    try {
      const res = await fetch(`/api/admin/vps/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
        credentials: 'include',
        body: JSON.stringify({ status: 'REJECTED', rejectionReason: reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal menolak pesanan.');
      setFeedback({ type: 'ok', message: 'Pesanan VPS ditolak dengan alasan tercatat.' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menolak.' });
    }
  };

  const handleCompleteRenewal = async (renewal: AdminVpsRenewal) => {
    const baseMs = Math.max(Date.now(), new Date(renewal.previousExpiresAt).getTime());
    const newExp = new Date(baseMs + renewal.durationDays * 86400_000).toISOString();
    try {
      const res = await fetch(`/api/admin/vps/renewals/${encodeURIComponent(renewal.id)}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
        credentials: 'include',
        body: JSON.stringify({ newExpiresAt: newExp, adminNote: 'Perpanjangan manual diproses oleh admin.' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal memproses perpanjangan.');
      setFeedback({ type: 'ok', message: `Perpanjangan ${renewal.invoiceNumber} selesai diproses.` });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memproses.' });
    }
  };

  const openNewProduct = () => {
    setEditingProductId(null);
    setPCategory('windows-rdp');
    setPName('');
    setPCpu('2');
    setPRam('4');
    setPSsd('40');
    setPIpType('Windows RDP');
    setPBandwidth('Sesuai kebijakan provider');
    setPOsText('Windows Server 2022');
    setPWinVer('');
    setPLocation('');
    setPProvider('');
    setPBaseCost('0');
    setPIpAddon('0');
    setPMarkup('7000');
    setPStock('');
    setPBadge('');
    setPActive(false);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: AdminVpsProduct) => {
    setEditingProductId(p.id);
    setPCategory(p.categorySlug as 'nat' | 'dedicated-ip' | 'windows-rdp');
    setPName(p.name);
    setPCpu(String(p.cpuVcpu));
    setPRam(String(p.ramGb));
    setPSsd(String(p.storageGb));
    setPIpType(p.ipType);
    setPBandwidth(p.bandwidthInfo);
    setPOsText(p.osOptions.join(', '));
    setPWinVer(p.windowsVersion || '');
    setPLocation(p.location || '');
    setPProvider(p.providerName || '');
    setPBaseCost(String(p.baseCostIdr));
    setPIpAddon(String(p.ipAddonCostIdr));
    setPMarkup(String(p.markupIdr));
    setPStock(p.stockCount === null ? '' : String(p.stockCount));
    setPBadge(p.badge || '');
    setPActive(p.isActive);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    setFeedback(null);
    try {
      const payload = {
        categorySlug: pCategory,
        name: pName,
        cpuVcpu: Number(pCpu),
        ramGb: Number(pRam),
        storageGb: Number(pSsd),
        ipType: pIpType,
        bandwidthInfo: pBandwidth,
        osOptions: pOsText.split(',').map((s) => s.trim()).filter(Boolean),
        windowsVersion: pWinVer || null,
        location: pLocation || null,
        providerName: pProvider || null,
        baseCostIdr: Number(pBaseCost),
        ipAddonCostIdr: Number(pIpAddon),
        markupIdr: Number(pMarkup),
        durationDays: 30,
        stockCount: pStock.trim() === '' ? null : Number(pStock),
        badge: pBadge || null,
        isActive: pActive,
      };
      const url = editingProductId
        ? `/api/admin/vps/products/${encodeURIComponent(editingProductId)}`
        : '/api/admin/vps/products';
      const res = await fetch(url, {
        method: editingProductId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal menyimpan produk.');
      setProductModalOpen(false);
      setFeedback({ type: 'ok', message: `Produk ${data.product.name} berhasil disimpan.` });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menyimpan produk.' });
    } finally {
      setSavingProduct(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'orders', label: `VPS Orders (${orders.length})` },
              { id: 'products', label: `VPS Management (${products.length})` },
              { id: 'renewals', label: `Perpanjangan (${renewals.length})` },
              { id: 'logs', label: 'Log Admin' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                subTab === t.id
                  ? 'bg-[#06B6D4]/15 border-[#06B6D4] text-[#FAFAFA]'
                  : 'bg-[#141418] border-[#27272A] text-[#A1A1AA]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#A1A1AA] border border-[#27272A] rounded-lg cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-lg border text-xs ${
            feedback.type === 'ok'
              ? 'bg-[#06B6D4]/10 border-[#06B6D4]/40 text-[#FAFAFA]'
              : 'bg-red-500/10 border-red-500/40 text-red-300'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 text-[#06B6D4]" /> : <AlertCircle className="w-4 h-4" />}
          <span>{feedback.message}</span>
        </div>
      )}

      {subTab === 'orders' && (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-[#A1A1AA]">
                <th className="py-3 px-4 font-medium">Order / Pelanggan</th>
                <th className="py-3 px-4 font-medium">Paket</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium">Bayar</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-[#A1A1AA]">Belum ada pesanan VPS.</td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 px-4">
                      <div className="font-mono text-[#FAFAFA]">{o.orderNumber}</div>
                      <div className="text-[11px] text-[#A1A1AA]">{o.customer?.email || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-[#E4E4E7] whitespace-nowrap">
                      {o.snapshotProductName} · {o.requestedOs}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA] whitespace-nowrap">
                      {formatIdr(o.snapshotTotalPriceIdr)}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#A1A1AA] whitespace-nowrap">{o.paymentStatus}</td>
                    <td className="py-3 px-4 font-mono text-[#06B6D4] whitespace-nowrap">{o.status}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {o.paymentStatus === 'PAID' && o.status !== 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => openActivateModal(o)}
                          className="px-2.5 py-1 text-[11px] font-medium bg-[#8B5CF6] text-white rounded-md cursor-pointer"
                        >
                          Aktifkan VPS
                        </button>
                      )}
                      {o.status !== 'ACTIVE' && o.status !== 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => void handleRejectOrder(o.id)}
                          className="px-2.5 py-1 text-[11px] text-red-300 border border-red-500/30 rounded-md cursor-pointer"
                        >
                          Tolak
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'products' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openNewProduct}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#8B5CF6] text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Produk / Windows RDP</span>
            </button>
          </div>
          <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-[#A1A1AA]">
                  <th className="py-3 px-4 font-medium">Produk</th>
                  <th className="py-3 px-4 font-medium">Spek</th>
                  <th className="py-3 px-4 font-medium text-right">Modal</th>
                  <th className="py-3 px-4 font-medium text-right">IP Addon</th>
                  <th className="py-3 px-4 font-medium text-right">Markup</th>
                  <th className="py-3 px-4 font-medium text-right">Harga Jual</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-xs">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#FAFAFA]">{p.name}</div>
                      <div className="text-[11px] text-[#A1A1AA]">{p.categorySlug}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#A1A1AA] whitespace-nowrap">
                      {p.cpuVcpu}C / {p.ramGb}G / {p.storageGb}G
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#A1A1AA] whitespace-nowrap">
                      {formatIdr(p.baseCostIdr)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#A1A1AA] whitespace-nowrap">
                      {formatIdr(p.ipAddonCostIdr)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#06B6D4] whitespace-nowrap">
                      {formatIdr(p.markupIdr)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA] font-medium whitespace-nowrap">
                      {formatIdr(p.sellPriceIdr)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {p.isActive ? <span className="text-[#06B6D4]">Aktif</span> : <span className="text-[#A1A1AA]">Nonaktif</span>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEditProduct(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-[#27272A] rounded-md text-[#FAFAFA] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'renewals' && (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-[#A1A1AA]">
                <th className="py-3 px-4 font-medium">Invoice</th>
                <th className="py-3 px-4 font-medium">Pelanggan</th>
                <th className="py-3 px-4 font-medium text-right">Harga</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {renewals.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-[#A1A1AA]">Belum ada perpanjangan VPS.</td>
                </tr>
              ) : (
                renewals.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4 font-mono text-[#FAFAFA]">{r.invoiceNumber}</td>
                    <td className="py-3 px-4 text-[#A1A1AA]">{r.customer?.email || '—'}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA]">{formatIdr(r.snapshotPriceIdr)}</td>
                    <td className="py-3 px-4 font-mono text-[#06B6D4]">{r.status}</td>
                    <td className="py-3 px-4 text-right">
                      {r.paymentStatus === 'PAID' && r.status !== 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() => void handleCompleteRenewal(r)}
                          className="px-2.5 py-1 text-[11px] font-medium bg-[#8B5CF6] text-white rounded-md cursor-pointer"
                        >
                          Selesaikan Perpanjangan
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'logs' && (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-[#A1A1AA]">
                <th className="py-3 px-4 font-medium">Waktu</th>
                <th className="py-3 px-4 font-medium">Aksi</th>
                <th className="py-3 px-4 font-medium">Target</th>
                <th className="py-3 px-4 font-medium">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {adminLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 text-[#A1A1AA] whitespace-nowrap">{new Date(l.createdAt).toLocaleString('id-ID')}</td>
                  <td className="py-2.5 px-4 font-mono text-[#FAFAFA] whitespace-nowrap">{l.action}</td>
                  <td className="py-2.5 px-4 font-mono text-[#A1A1AA] whitespace-nowrap">{l.targetId}</td>
                  <td className="py-2.5 px-4 text-[#A1A1AA]">{l.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Manual Activation Modal */}
      {activatingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 overflow-y-auto">
          <form onSubmit={(e) => void handleActivate(e)} className="w-full max-w-lg bg-[#141418] border border-[#27272A] rounded-2xl p-6 space-y-4 my-8">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#FAFAFA]">Aktivasi Manual VPS</h3>
                <p className="font-mono text-xs text-[#06B6D4]">{activatingOrder.orderNumber}</p>
              </div>
              <button type="button" onClick={() => setActivatingOrder(null)} className="p-1 text-[#A1A1AA] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <input required value={actProvider} onChange={(e) => setActProvider(e.target.value)} placeholder="Provider" className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required value={actVpsId} onChange={(e) => setActVpsId(e.target.value)} placeholder="VPS ID di Provider" className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required value={actIp} onChange={(e) => setActIp(e.target.value)} placeholder="IP Address" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="number" value={actPort} onChange={(e) => setActPort(e.target.value)} placeholder="Port SSH/RDP" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required value={actUser} onChange={(e) => setActUser(e.target.value)} placeholder="Username" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="password" value={actPass} onChange={(e) => setActPass(e.target.value)} placeholder="Password Root (Dienkripsi)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required value={actOs} onChange={(e) => setActOs(e.target.value)} placeholder="Sistem Operasi" className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="date" value={actExpires} onChange={(e) => setActExpires(e.target.value)} className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
            </div>
            <input value={actNote} onChange={(e) => setActNote(e.target.value)} placeholder="Catatan untuk pelanggan (opsional)" className="w-full px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActivatingOrder(null)} className="px-3.5 py-2 text-xs border border-[#27272A] rounded-lg text-[#A1A1AA] cursor-pointer">Batal</button>
              <button type="submit" disabled={activating} className="px-4 py-2 text-xs font-medium bg-[#8B5CF6] text-white rounded-lg cursor-pointer">
                {activating ? 'Mengaktifkan...' : 'Aktifkan VPS'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product Create/Edit Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 overflow-y-auto">
          <form onSubmit={(e) => void handleSaveProduct(e)} className="w-full max-w-lg bg-[#141418] border border-[#27272A] rounded-2xl p-6 space-y-4 my-8 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#FAFAFA]">
                {editingProductId ? 'Edit Produk VPS' : 'Tambah Produk VPS'}
              </h3>
              <button type="button" onClick={() => setProductModalOpen(false)} className="p-1 text-[#A1A1AA] cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select value={pCategory} onChange={(e) => setPCategory(e.target.value as 'nat' | 'dedicated-ip' | 'windows-rdp')} className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]">
                <option value="nat">VPS NAT</option>
                <option value="dedicated-ip">VPS Dedicated IP</option>
                <option value="windows-rdp">Premium Windows RDP</option>
              </select>
              <input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Nama Paket" className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="number" min={1} value={pCpu} onChange={(e) => setPCpu(e.target.value)} placeholder="CPU (vCPU)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="number" min={0.5} step="0.5" value={pRam} onChange={(e) => setPRam(e.target.value)} placeholder="RAM (GB)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="number" min={1} value={pSsd} onChange={(e) => setPSsd(e.target.value)} placeholder="SSD (GB)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required value={pIpType} onChange={(e) => setPIpType(e.target.value)} placeholder="Tipe IP" className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input value={pLocation} onChange={(e) => setPLocation(e.target.value)} placeholder="Lokasi Server" className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input value={pProvider} onChange={(e) => setPProvider(e.target.value)} placeholder="Nama Provider" className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="number" min={0} value={pBaseCost} onChange={(e) => setPBaseCost(e.target.value)} placeholder="Harga Modal (IDR)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="number" min={0} value={pIpAddon} onChange={(e) => setPIpAddon(e.target.value)} placeholder="Addon IPv4 (IDR)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input required type="number" min={0} value={pMarkup} onChange={(e) => setPMarkup(e.target.value)} placeholder="Markup (IDR)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
              <input type="number" min={0} value={pStock} onChange={(e) => setPStock(e.target.value)} placeholder="Stok (kosong = bebas)" className="px-3 py-2 font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
            </div>
            <input value={pWinVer} onChange={(e) => setPWinVer(e.target.value)} placeholder="Versi Windows (wajib utk Windows RDP aktif)" className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
            <input required value={pOsText} onChange={(e) => setPOsText(e.target.value)} placeholder="OS (pisahkan koma)" className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
            <input value={pBandwidth} onChange={(e) => setPBandwidth(e.target.value)} placeholder="Info Bandwidth" className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]" />
            <div className="flex items-center justify-between gap-3">
              <select value={pBadge} onChange={(e) => setPBadge(e.target.value as '' | 'POPULER' | 'HEMAT')} className="px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA]">
                <option value="">Tanpa Badge</option>
                <option value="POPULER">POPULER</option>
                <option value="HEMAT">HEMAT</option>
              </select>
              <label className="flex items-center gap-2 text-[#FAFAFA] cursor-pointer">
                <input type="checkbox" checked={pActive} onChange={(e) => setPActive(e.target.checked)} className="accent-[#8B5CF6]" />
                <span>Publikasikan / Aktif</span>
              </label>
            </div>
            <p className="font-mono text-[#06B6D4]">
              Harga Jual Otomatis: {formatIdr((Number(pBaseCost) || 0) + (Number(pIpAddon) || 0) + (Number(pMarkup) || 0))} / 30 hari
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setProductModalOpen(false)} className="px-3.5 py-2 border border-[#27272A] rounded-lg text-[#A1A1AA] cursor-pointer">Batal</button>
              <button type="submit" disabled={savingProduct} className="px-4 py-2 font-medium bg-[#8B5CF6] text-white rounded-lg cursor-pointer">
                {savingProduct ? 'Menyimpan...' : 'Simpan Produk'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
