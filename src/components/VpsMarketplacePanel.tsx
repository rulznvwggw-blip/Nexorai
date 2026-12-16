import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Server,
  Cpu,
  HardDrive,
  Globe,
  ShieldCheck,
  Search,
  X,
  Check,
  AlertCircle,
  Clock,
  ExternalLink,
} from 'lucide-react';

interface VpsCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  isAvailable: boolean;
  activeProductCount: number;
}

interface VpsProduct {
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
  sellPriceIdr: number;
  durationDays: number;
  stockCount: number | null;
  badge: 'POPULER' | 'HEMAT' | null;
  isActive: boolean;
}

interface VpsMarketplacePanelProps {
  onOrderCreated?: () => void;
}

function formatIdr(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function VpsMarketplacePanel({ onOrderCreated }: VpsMarketplacePanelProps) {
  const [categories, setCategories] = useState<VpsCategory[]>([]);
  const [products, setProducts] = useState<VpsProduct[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [paymentConfigured, setPaymentConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState<string>('nat');
  const [search, setSearch] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRam, setMinRam] = useState('0');
  const [minCpu, setMinCpu] = useState('0');
  const [locationFilter, setLocationFilter] = useState('all');

  // Order Modal State
  const [orderingProduct, setOrderingProduct] = useState<VpsProduct | null>(null);
  const [serviceName, setServiceName] = useState('');
  const [requestedOs, setRequestedOs] = useState('');
  const [requestedUsername, setRequestedUsername] = useState('root');
  const [requestedAuthMethod, setRequestedAuthMethod] = useState<'password' | 'ssh_key'>('password');
  const [requestedSshPublicKey, setRequestedSshPublicKey] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [durationMonths, setDurationMonths] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<{
    orderNumber: string;
    totalPriceIdr: number;
    paymentConfigured: boolean;
    paymentNotice?: string;
    checkoutUrl?: string | null;
    qrisString?: string | null;
  } | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/vps/catalog', { credentials: 'include' });
      const data = await res.json();
      if (res.ok) {
        setCategories(data.categories || []);
        setProducts(data.products || []);
        setLocations(data.locations || []);
        setPaymentConfigured(Boolean(data.paymentConfigured));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const maxP = maxPrice.trim() ? Number(maxPrice) : null;
    const mRam = Number(minRam) || 0;
    const mCpu = Number(minCpu) || 0;

    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.categorySlug !== selectedCategory) return false;
      if (maxP !== null && Number.isFinite(maxP) && p.sellPriceIdr > maxP) return false;
      if (mRam > 0 && p.ramGb < mRam) return false;
      if (mCpu > 0 && p.cpuVcpu < mCpu) return false;
      if (locationFilter !== 'all' && (p.location || '') !== locationFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.ipType.toLowerCase().includes(q) ||
        p.osOptions.some((os) => os.toLowerCase().includes(q))
      );
    });
  }, [products, selectedCategory, search, maxPrice, minRam, minCpu, locationFilter]);

  const openOrderModal = (product: VpsProduct) => {
    setOrderingProduct(product);
    setServiceName(`${product.name.toLowerCase().replace(/\s+/g, '-')}-server`);
    setRequestedOs(product.osOptions[0] || 'Ubuntu 22.04 LTS');
    setRequestedUsername('root');
    setRequestedAuthMethod('password');
    setRequestedSshPublicKey('');
    setCustomerNote('');
    setDurationMonths(1);
    setOrderError(null);
    setOrderSuccess(null);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderingProduct) return;
    setSubmitting(true);
    setOrderError(null);
    try {
      const res = await fetch('/api/vps/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'nexora-web',
        },
        credentials: 'include',
        body: JSON.stringify({
          productId: orderingProduct.id,
          serviceName,
          requestedOs,
          requestedUsername,
          requestedAuthMethod,
          requestedSshPublicKey: requestedAuthMethod === 'ssh_key' ? requestedSshPublicKey : null,
          customerNote,
          durationMonths,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gagal membuat pesanan VPS.');
      setOrderSuccess({
        orderNumber: data.order.orderNumber,
        totalPriceIdr: data.order.snapshotTotalPriceIdr,
        paymentConfigured: Boolean(data.paymentConfigured),
        paymentNotice: data.paymentNotice || data.paymentError,
        checkoutUrl: data.order.checkoutUrl,
        qrisString: data.order.qrisString,
      });
      onOrderCreated?.();
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : 'Gagal membuat pesanan VPS.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeCategoryObj = categories.find((c) => c.slug === selectedCategory);

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <section className="bg-[#141418] border border-[#27272A] rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#06B6D4]">
            <Server className="w-4 h-4" />
            <span>NEXORA Cloud Infrastructure</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAFAFA] tracking-tight">
            VPS Marketplace
          </h1>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Pilihan VPS Linux <strong className="text-[#FAFAFA] font-medium">NAT</strong>,{' '}
            <strong className="text-[#FAFAFA] font-medium">Dedicated IP (IPv4 dedicated)</strong>, dan kategori{' '}
            <strong className="text-[#FAFAFA] font-medium">Premium Windows RDP</strong>. Semua pesanan diproses dengan{' '}
            <span className="text-[#FAFAFA]">aktivasi manual oleh admin</span> setelah pembayaran terverifikasi PayKita.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 shrink-0 text-xs">
          <div className="bg-[#09090B] border border-[#27272A] rounded-xl p-4 space-y-1">
            <ShieldCheck className="w-4 h-4 text-[#8B5CF6]" />
            <p className="text-[#A1A1AA]">Aktivasi</p>
            <p className="font-medium text-[#FAFAFA]">Manual Admin</p>
          </div>
          <div className="bg-[#09090B] border border-[#27272A] rounded-xl p-4 space-y-1">
            <Clock className="w-4 h-4 text-[#06B6D4]" />
            <p className="text-[#A1A1AA]">Siklus</p>
            <p className="font-mono tabular-nums font-medium text-[#FAFAFA]">30 Hari</p>
          </div>
        </div>
      </section>

      {!paymentConfigured && (
        <div className="flex items-start gap-3 px-4 py-3 bg-[#141418] border border-amber-500/30 rounded-xl text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            PayKita (<code className="font-mono">PAYKITA_API_KEY</code>) belum dikonfigurasi pada server. Anda tetap dapat membuat pesanan internal (status <span className="font-mono">UNPAID</span>), tetapi QRIS pembayaran otomatis belum aktif.
          </p>
        </div>
      )}

      {/* Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {categories.map((cat) => {
          const active = selectedCategory === cat.slug;
          return (
            <button
              key={cat.slug}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
                  : 'bg-[#141418] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {cat.name}{' '}
              <span className="font-mono tabular-nums text-[11px] opacity-75">
                ({cat.activeProductCount})
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedCategory === 'all'
              ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
              : 'bg-[#141418] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
          }`}
        >
          Semua Paket
        </button>
      </div>

      {/* Category Info Notice */}
      {activeCategoryObj && (
        <p className="text-xs text-[#A1A1AA]">
          {activeCategoryObj.description}
        </p>
      )}

      {/* Filters Toolbar */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 bg-[#141418] border border-[#27272A] rounded-xl p-4">
        <div className="col-span-2 md:col-span-1 relative">
          <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari paket..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
          />
        </div>
        <select
          value={minCpu}
          onChange={(e) => setMinCpu(e.target.value)}
          className="px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
        >
          <option value="0">Semua CPU</option>
          <option value="1">Min 1 vCPU</option>
          <option value="2">Min 2 vCPU</option>
          <option value="4">Min 4 vCPU</option>
        </select>
        <select
          value={minRam}
          onChange={(e) => setMinRam(e.target.value)}
          className="px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
        >
          <option value="0">Semua RAM</option>
          <option value="1">Min 1 GB</option>
          <option value="2">Min 2 GB</option>
          <option value="4">Min 4 GB</option>
          <option value="8">Min 8 GB</option>
        </select>
        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
        >
          <option value="all">Semua Lokasi</option>
          {locations.map((loc) => (
            <option key={loc} value={loc}>{loc}</option>
          ))}
        </select>
        <input
          type="number"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Harga maks (IDR)"
          className="px-3 py-2 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
        />
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-10 text-center text-sm text-[#A1A1AA]">
          Memuat katalog VPS...
        </div>
      ) : selectedCategory === 'windows-rdp' && filteredProducts.length === 0 ? (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 sm:p-10 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#09090B] border border-[#27272A] mx-auto">
            <Server className="w-5 h-5 text-[#A1A1AA]" />
          </div>
          <h3 className="text-base font-semibold text-[#FAFAFA]">
            Premium Windows RDP Belum Tersedia
          </h3>
          <p className="text-sm text-[#A1A1AA] max-w-lg mx-auto leading-relaxed">
            Kategori ini sengaja dikosongkan sampai administrator memverifikasi dan mengaktifkan produk Windows RDP resmi (lengkap dengan versi Windows, lokasi, provider, harga modal, dan stok).
          </p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 text-center text-sm text-[#A1A1AA]">
          Tidak ada paket VPS yang sesuai dengan filter Anda.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((p) => (
            <article
              key={p.id}
              className="bg-[#141418] border border-[#27272A] hover:border-[#8B5CF6]/50 rounded-xl p-5 flex flex-col justify-between gap-5 transition-colors"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#FAFAFA]">{p.name}</h3>
                    <p className="text-xs text-[#06B6D4] mt-0.5">{p.ipType}</p>
                  </div>
                  {p.badge && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                        p.badge === 'POPULER'
                          ? 'text-[#8B5CF6] border-[#8B5CF6]/40 bg-[#8B5CF6]/10'
                          : 'text-[#06B6D4] border-[#06B6D4]/40 bg-[#06B6D4]/10'
                      }`}
                    >
                      {p.badge}
                    </span>
                  )}
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center gap-2.5 text-[#E4E4E7]">
                    <Cpu className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                    <span className="font-mono tabular-nums">{p.cpuVcpu} vCPU</span>
                    <span className="text-[#27272A]">·</span>
                    <span className="font-mono tabular-nums">{p.ramGb} GB RAM</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-[#E4E4E7]">
                    <HardDrive className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                    <span className="font-mono tabular-nums">{p.storageGb} GB SSD</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-[#A1A1AA]">
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{p.bandwidthInfo}</span>
                  </div>
                </div>

                <div className="text-[11px] text-[#A1A1AA] space-y-1 pt-2 border-t border-[#27272A]">
                  <p className="truncate">
                    OS: <span className="text-[#E4E4E7]">{p.windowsVersion || p.osOptions.join(', ')}</span>
                  </p>
                  <p>
                    Lokasi: <span className="text-[#E4E4E7]">{p.location || '—'}</span>
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-[#27272A]">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-xl font-semibold tabular-nums text-[#FAFAFA]">
                    {formatIdr(p.sellPriceIdr)}
                  </span>
                  <span className="text-[11px] text-[#A1A1AA]">/ {p.durationDays} hari</span>
                </div>
                <button
                  type="button"
                  onClick={() => openOrderModal(p)}
                  className="w-full py-2.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-lg transition-colors cursor-pointer"
                >
                  Pesan Sekarang
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Order Modal */}
      {orderingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 overflow-y-auto">
          <div className="w-full max-w-lg bg-[#141418] border border-[#27272A] rounded-2xl p-6 space-y-5 my-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">
                  Pesan {orderingProduct.name}
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  {orderingProduct.cpuVcpu} vCPU · {orderingProduct.ramGb} GB RAM · {orderingProduct.storageGb} GB SSD · {orderingProduct.ipType}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrderingProduct(null)}
                className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                aria-label="Tutup form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {orderSuccess ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#06B6D4]/10 border border-[#06B6D4]/30 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-[#06B6D4] font-semibold">
                    <Check className="w-4 h-4" />
                    <span>Pesanan {orderSuccess.orderNumber} Dibuat</span>
                  </div>
                  <p className="text-[#FAFAFA] font-mono tabular-nums">
                    Total Tagihan: {formatIdr(orderSuccess.totalPriceIdr)}
                  </p>
                  {orderSuccess.paymentNotice && (
                    <p className="text-[#A1A1AA] leading-relaxed">{orderSuccess.paymentNotice}</p>
                  )}
                  {orderSuccess.checkoutUrl && (
                    <a
                      href={orderSuccess.checkoutUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#06B6D4] hover:underline font-medium"
                    >
                      <span>Buka Pembayaran PayKita</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
                <p className="text-xs text-[#A1A1AA]">
                  Setelah pembayaran terverifikasi, status pesanan otomatis berubah menjadi{' '}
                  <span className="font-mono text-[#FAFAFA]">PAID_PENDING_ACTIVATION</span> dan menunggu aktivasi manual admin.
                </p>
                <button
                  type="button"
                  onClick={() => setOrderingProduct(null)}
                  className="w-full py-2.5 text-xs font-medium bg-[#8B5CF6] text-white rounded-lg cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitOrder(e)} className="space-y-4">
                {orderError && (
                  <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                    {orderError}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs text-[#A1A1AA]">Nama Layanan</label>
                  <input
                    type="text"
                    required
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    placeholder="Contoh: bot-trading-sg"
                    className="w-full px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs text-[#A1A1AA]">Sistem Operasi</label>
                    <select
                      value={requestedOs}
                      onChange={(e) => setRequestedOs(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                    >
                      {orderingProduct.osOptions.map((os) => (
                        <option key={os} value={os}>{os}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-[#A1A1AA]">Durasi Berlangganan</label>
                    <select
                      value={durationMonths}
                      onChange={(e) => setDurationMonths(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                    >
                      <option value={1}>1 Bulan (30 hari)</option>
                      <option value={3}>3 Bulan (90 hari)</option>
                      <option value={6}>6 Bulan (180 hari)</option>
                      <option value={12}>12 Bulan (360 hari)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs text-[#A1A1AA]">Username Diinginkan</label>
                    <input
                      type="text"
                      required
                      pattern="[a-zA-Z0-9_-]+"
                      value={requestedUsername}
                      onChange={(e) => setRequestedUsername(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-[#A1A1AA]">Metode Akses Awal</label>
                    <select
                      value={requestedAuthMethod}
                      onChange={(e) => setRequestedAuthMethod(e.target.value as 'password' | 'ssh_key')}
                      className="w-full px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                    >
                      <option value="password">Password (dibuat admin)</option>
                      <option value="ssh_key">SSH Public Key</option>
                    </select>
                  </div>
                </div>

                {requestedAuthMethod === 'ssh_key' && (
                  <div className="space-y-1">
                    <label className="block text-xs text-[#A1A1AA]">SSH Public Key</label>
                    <textarea
                      rows={3}
                      value={requestedSshPublicKey}
                      onChange={(e) => setRequestedSshPublicKey(e.target.value)}
                      placeholder="ssh-ed25519 AAAA..."
                      className="w-full px-3 py-2 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs text-[#A1A1AA]">Catatan Tambahan (opsional)</label>
                  <input
                    type="text"
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Jangan pernah menulis password akun utama di sini"
                    className="w-full px-3 py-2 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] outline-none"
                  />
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#27272A] text-xs">
                  <span className="text-[#A1A1AA]">Total ({durationMonths * 30} hari)</span>
                  <span className="font-mono text-base font-semibold tabular-nums text-[#FAFAFA]">
                    {formatIdr(orderingProduct.sellPriceIdr * durationMonths)}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderingProduct(null)}
                    className="px-4 py-2 text-xs text-[#A1A1AA] border border-[#27272A] rounded-lg cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Memproses...' : 'Buat Pesanan'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
