import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  emailVerified: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  rememberMe: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface TokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  status: 'active' | 'revoked';
  usageLimitIdr: number | null;
  usedIdr: number;
  requestCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface BalanceRecord {
  id: string;
  userId: string;
  availableBalance: number; // STRICT integer IDR
  updatedAt: string;
}

export interface DepositRecord {
  id: string;
  userId: string;
  invoiceNumber: string;
  paykitaOrderId: string | null;
  reference: string;
  baseAmount: number; // STRICT integer IDR
  payAmount: number | null; // STRICT integer IDR returned by PayKita
  status: 'pending' | 'paid' | 'expired' | 'cancelled' | 'failed';
  qrisString: string | null;
  checkoutUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentEventRecord {
  id: string;
  providerEventId: string;
  orderId: string | null;
  eventType: string;
  signatureVerified: boolean;
  processingStatus: 'received' | 'processed' | 'duplicate' | 'failed' | 'rejected';
  errorMessage: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  type: 'deposit' | 'usage_deduction' | 'refund' | 'admin_adjustment';
  amount: number; // STRICT integer IDR
  balanceBefore: number;
  balanceAfter: number;
  reference: string;
  description: string;
  createdAt: string;
}

export interface UsageLogRecord {
  id: string;
  requestId: string;
  userId: string;
  apiKeyId: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costIdr: number; // Integer IDR
  statusCode: number;
  snapshotInputPricePer1M?: number;
  snapshotOutputPricePer1M?: number;
  snapshotPricingSource?: 'global' | 'model_override';
  createdAt: string;
}

export interface GlobalPricingRecord {
  baseInputPricePer1M: number; // Default 600 IDR / 1M (= Rp60.000 / 100M)
  baseOutputPricePer1M: number; // Default 600 IDR / 1M (= Rp60.000 / 100M)
  defaultMarginPercent: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface ModelPricingOverrideRecord {
  id: string;
  modelId: string;
  inputPricePer1M: number;
  outputPricePer1M: number;
  marginPercent: number;
  isActive: boolean;
  updatedBy: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface PriceChangeHistoryRecord {
  id: string;
  scope: 'global' | 'model';
  modelId: string | null;
  previousInputPer1M: number | null;
  previousOutputPer1M: number | null;
  newInputPer1M: number;
  newOutputPer1M: number;
  marginPercent: number | null;
  isActive: boolean | null;
  changedBy: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminLogRecord {
  id: string;
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SettingsRecord {
  minimumDepositIdr: number;
  minimumRequestBalanceIdr: number;
  defaultTtlSeconds: number;
  updatedAt: string;
}

export interface VpsCategoryRecord {
  id: string;
  slug: 'nat' | 'dedicated-ip' | 'windows-rdp' | string;
  name: string;
  description: string;
  isAvailable: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface VpsProductRecord {
  id: string;
  categoryId: string;
  categorySlug: string;
  slug: string;
  name: string;
  cpuVcpu: number;
  ramGb: number;
  storageGb: number;
  ipType: 'NAT IPv4' | 'Dedicated IPv4' | 'Windows RDP' | string;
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
  createdAt: string;
  updatedAt: string;
}

export type VpsOrderStatus =
  | 'UNPAID'
  | 'PAID_PENDING_ACTIVATION'
  | 'PROCESSING'
  | 'ACTIVE'
  | 'REJECTED'
  | 'EXPIRED'
  | 'SUSPENDED';

export interface VpsOrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  productId: string;
  serviceName: string;
  requestedOs: string;
  requestedUsername: string;
  requestedAuthMethod: 'password' | 'ssh_key';
  requestedSshPublicKey: string | null;
  customerNote: string | null;
  durationDays: number;
  // Immutable price snapshot
  snapshotProductName: string;
  snapshotCategorySlug: string;
  snapshotCpuVcpu: number;
  snapshotRamGb: number;
  snapshotStorageGb: number;
  snapshotIpType: string;
  snapshotBaseCostIdr: number;
  snapshotIpAddonCostIdr: number;
  snapshotMarkupIdr: number;
  snapshotTotalPriceIdr: number;
  // Separated payment tracking
  paymentStatus: 'UNPAID' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED';
  paykitaOrderId: string | null;
  paykitaReference: string | null;
  paykitaPayAmount: number | null;
  qrisString: string | null;
  checkoutUrl: string | null;
  paymentExpiresAt: string | null;
  paidAt: string | null;
  // Manual activation status
  status: VpsOrderStatus;
  adminInternalNote: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VpsServiceRecord {
  id: string;
  orderId: string;
  userId: string;
  productId: string;
  serviceName: string;
  providerName: string;
  providerVpsId: string;
  ipAddress: string;
  sshPort: number;
  username: string;
  operatingSystem: string;
  status: 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | 'TERMINATED';
  customerNote: string | null;
  activatedAt: string;
  expiresAt: string;
  activatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VpsCredentialRecord {
  id: string;
  serviceId: string;
  encryptedPayload: string;
  iv: string;
  authTag: string;
  keyVersion: string;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VpsRenewalRecord {
  id: string;
  serviceId: string;
  userId: string;
  invoiceNumber: string;
  durationDays: number;
  snapshotPriceIdr: number;
  paymentStatus: 'UNPAID' | 'PAID' | 'EXPIRED' | 'CANCELLED';
  paykitaOrderId: string | null;
  paykitaReference: string | null;
  paykitaPayAmount: number | null;
  qrisString: string | null;
  checkoutUrl: string | null;
  paymentExpiresAt: string | null;
  paidAt: string | null;
  status: 'UNPAID' | 'PAID_PENDING_ADMIN' | 'COMPLETED' | 'REJECTED';
  previousExpiresAt: string;
  newExpiresAt: string | null;
  adminNote: string | null;
  processedBy: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VpsActivationLogRecord {
  id: string;
  orderId: string | null;
  serviceId: string | null;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  actorId: string | null;
  note: string | null;
  createdAt: string;
}

export interface VpsAdminLogRecord {
  id: string;
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface VpsNotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  relatedOrderId: string | null;
  relatedServiceId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface DatabaseState {
  users: UserRecord[];
  sessions: SessionRecord[];
  emailVerificationTokens: TokenRecord[];
  passwordResetTokens: TokenRecord[];
  apiKeys: ApiKeyRecord[];
  balances: BalanceRecord[];
  deposits: DepositRecord[];
  paymentEvents: PaymentEventRecord[];
  transactions: TransactionRecord[];
  usageLogs: UsageLogRecord[];
  adminLogs: AdminLogRecord[];
  settings: SettingsRecord;
  globalPricing: GlobalPricingRecord;
  modelPricingOverrides: ModelPricingOverrideRecord[];
  priceChangeHistory: PriceChangeHistoryRecord[];
  // Phase VPS tables
  vpsCategories: VpsCategoryRecord[];
  vpsProducts: VpsProductRecord[];
  vpsOrders: VpsOrderRecord[];
  vpsServices: VpsServiceRecord[];
  vpsCredentials: VpsCredentialRecord[];
  vpsRenewals: VpsRenewalRecord[];
  vpsActivationLogs: VpsActivationLogRecord[];
  vpsAdminLogs: VpsAdminLogRecord[];
  vpsNotifications: VpsNotificationRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'nexora-phase3.json');

function createDefaultVpsCatalog(now: string): {
  vpsCategories: VpsCategoryRecord[];
  vpsProducts: VpsProductRecord[];
} {
  const catNatId = 'vps-cat-nat';
  const catDedId = 'vps-cat-dedicated-ip';
  const catWinId = 'vps-cat-windows-rdp';

  const vpsCategories: VpsCategoryRecord[] = [
    {
      id: catNatId,
      slug: 'nat',
      name: 'VPS NAT',
      description: 'VPS Linux ekonomis dengan shared IPv4 NAT & port forwarding. Cocok untuk bot, API, dan eksperimen.',
      isAvailable: true,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: catDedId,
      slug: 'dedicated-ip',
      name: 'VPS Dedicated IP',
      description: 'Paket VPS Linux dengan 1 alamat IPv4 dedicated penuh (+Rp20.000/bulan). Bukan CPU dedicated.',
      isAvailable: true,
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: catWinId,
      slug: 'windows-rdp',
      name: 'Premium Windows RDP',
      description: 'Kategori khusus Windows RDP terverifikasi. Belum tersedia sampai admin mengaktifkan produk yang valid.',
      isAvailable: false,
      sortOrder: 3,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const linuxOs = ['Ubuntu 22.04 LTS', 'Ubuntu 24.04 LTS', 'Debian 12'];
  const defaultMarkup = 7000;
  const ipv4AddonCost = 20000;

  const natSpecs: Array<{
    slug: string;
    name: string;
    cpu: number;
    ram: number;
    ssd: number;
    base: number;
    badge: 'POPULER' | 'HEMAT' | null;
  }> = [
    { slug: 'nat-1', name: 'NAT 1', cpu: 1, ram: 1, ssd: 10, base: 10000, badge: 'HEMAT' },
    { slug: 'nat-2', name: 'NAT 2', cpu: 1, ram: 2, ssd: 10, base: 12500, badge: null },
    { slug: 'nat-3', name: 'NAT 3', cpu: 1, ram: 1, ssd: 15, base: 15000, badge: null },
    { slug: 'nat-4', name: 'NAT 4', cpu: 2, ram: 2, ssd: 10, base: 15000, badge: 'POPULER' },
    { slug: 'nat-5', name: 'NAT 5', cpu: 1, ram: 2, ssd: 20, base: 20000, badge: null },
    { slug: 'nat-6', name: 'NAT 6', cpu: 2, ram: 2, ssd: 20, base: 25000, badge: null },
    { slug: 'nat-7', name: 'NAT 7', cpu: 2, ram: 4, ssd: 15, base: 25000, badge: null },
    { slug: 'nat-8', name: 'NAT 8', cpu: 2, ram: 4, ssd: 30, base: 40000, badge: 'POPULER' },
    { slug: 'nat-9', name: 'NAT 9', cpu: 2, ram: 8, ssd: 20, base: 45000, badge: null },
    { slug: 'nat-10', name: 'NAT 10', cpu: 4, ram: 8, ssd: 25, base: 60000, badge: null },
    { slug: 'nat-11', name: 'NAT 11', cpu: 4, ram: 8, ssd: 30, base: 65000, badge: null },
  ];

  const dedicatedSpecs: Array<{
    slug: string;
    name: string;
    cpu: number;
    ram: number;
    ssd: number;
    base: number;
    badge: 'POPULER' | 'HEMAT' | null;
  }> = [
    { slug: 'dedicated-1', name: 'Dedicated 1', cpu: 1, ram: 1, ssd: 10, base: 10000, badge: 'HEMAT' },
    { slug: 'dedicated-2', name: 'Dedicated 2', cpu: 1, ram: 2, ssd: 10, base: 12500, badge: null },
    { slug: 'dedicated-3', name: 'Dedicated 3', cpu: 2, ram: 2, ssd: 10, base: 15000, badge: 'POPULER' },
    { slug: 'dedicated-4', name: 'Dedicated 4', cpu: 2, ram: 4, ssd: 30, base: 40000, badge: null },
    { slug: 'dedicated-5', name: 'Dedicated 5', cpu: 4, ram: 8, ssd: 30, base: 65000, badge: null },
  ];

  const vpsProducts: VpsProductRecord[] = [
    ...natSpecs.map((s) => ({
      id: `vps-prod-${s.slug}`,
      categoryId: catNatId,
      categorySlug: 'nat',
      slug: s.slug,
      name: s.name,
      cpuVcpu: s.cpu,
      ramGb: s.ram,
      storageGb: s.ssd,
      ipType: 'NAT IPv4',
      bandwidthInfo: 'Sesuai kebijakan provider',
      osOptions: linuxOs,
      windowsVersion: null,
      location: 'Indonesia / Asia',
      providerName: 'Provider VPS (Manual Activation)',
      baseCostIdr: s.base,
      ipAddonCostIdr: 0,
      markupIdr: defaultMarkup,
      sellPriceIdr: s.base + defaultMarkup,
      durationDays: 30,
      stockCount: null,
      badge: s.badge,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })),
    ...dedicatedSpecs.map((s) => ({
      id: `vps-prod-${s.slug}`,
      categoryId: catDedId,
      categorySlug: 'dedicated-ip',
      slug: s.slug,
      name: s.name,
      cpuVcpu: s.cpu,
      ramGb: s.ram,
      storageGb: s.ssd,
      ipType: 'Dedicated IPv4',
      bandwidthInfo: 'Sesuai kebijakan provider',
      osOptions: linuxOs,
      windowsVersion: null,
      location: 'Indonesia / Asia',
      providerName: 'Provider VPS (Manual Activation)',
      baseCostIdr: s.base,
      ipAddonCostIdr: ipv4AddonCost,
      markupIdr: defaultMarkup,
      sellPriceIdr: s.base + ipv4AddonCost + defaultMarkup,
      durationDays: 30,
      stockCount: null,
      badge: s.badge,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })),
  ];

  // Windows RDP intentionally has 0 seeded products until admin verifies and publishes real inventory
  return { vpsCategories, vpsProducts };
}

function createEmptyState(): DatabaseState {
  const now = new Date().toISOString();
  const vpsSeed = createDefaultVpsCatalog(now);
  return {
    users: [],
    sessions: [],
    emailVerificationTokens: [],
    passwordResetTokens: [],
    apiKeys: [],
    balances: [],
    deposits: [],
    paymentEvents: [],
    transactions: [],
    usageLogs: [],
    adminLogs: [],
    settings: {
      minimumDepositIdr: 10000,
      minimumRequestBalanceIdr: 0,
      defaultTtlSeconds: 600,
      updatedAt: now,
    },
    globalPricing: {
      baseInputPricePer1M: 600, // Rp60.000 / 100.000.000 token
      baseOutputPricePer1M: 600, // Rp60.000 / 100.000.000 token
      defaultMarginPercent: 0,
      updatedBy: null,
      updatedAt: now,
    },
    modelPricingOverrides: [],
    priceChangeHistory: [],
    vpsCategories: vpsSeed.vpsCategories,
    vpsProducts: vpsSeed.vpsProducts,
    vpsOrders: [],
    vpsServices: [],
    vpsCredentials: [],
    vpsRenewals: [],
    vpsActivationLogs: [],
    vpsAdminLogs: [],
    vpsNotifications: [],
  };
}

class TransactionalStore {
  private state: DatabaseState;
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): DatabaseState {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      }
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        const defaults = createEmptyState();
        return {
          ...defaults,
          ...parsed,
          settings: {
            ...defaults.settings,
            ...(parsed.settings || {}),
          },
          globalPricing: {
            ...defaults.globalPricing,
            ...(parsed.globalPricing || {}),
          },
          modelPricingOverrides: Array.isArray(parsed.modelPricingOverrides)
            ? parsed.modelPricingOverrides
            : [],
          priceChangeHistory: Array.isArray(parsed.priceChangeHistory)
            ? parsed.priceChangeHistory
            : [],
          vpsCategories:
            Array.isArray(parsed.vpsCategories) && parsed.vpsCategories.length > 0
              ? parsed.vpsCategories
              : defaults.vpsCategories,
          vpsProducts:
            Array.isArray(parsed.vpsProducts) && parsed.vpsProducts.length > 0
              ? parsed.vpsProducts
              : defaults.vpsProducts,
          vpsOrders: Array.isArray(parsed.vpsOrders) ? parsed.vpsOrders : [],
          vpsServices: Array.isArray(parsed.vpsServices) ? parsed.vpsServices : [],
          vpsCredentials: Array.isArray(parsed.vpsCredentials) ? parsed.vpsCredentials : [],
          vpsRenewals: Array.isArray(parsed.vpsRenewals) ? parsed.vpsRenewals : [],
          vpsActivationLogs: Array.isArray(parsed.vpsActivationLogs) ? parsed.vpsActivationLogs : [],
          vpsAdminLogs: Array.isArray(parsed.vpsAdminLogs) ? parsed.vpsAdminLogs : [],
          vpsNotifications: Array.isArray(parsed.vpsNotifications) ? parsed.vpsNotifications : [],
        };
      }
    } catch (err) {
      console.error('Failed to load local store, starting fresh:', err);
    }
    return createEmptyState();
  }

  private saveToDisk(): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpFile = `${DATA_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpFile, DATA_FILE);
  }

  /**
   * Serializes read-modify-write operations atomically to prevent race conditions
   * on balances, duplicate webhook credits, and double spending.
   */
  async runTransaction<T>(fn: (draft: DatabaseState) => T | Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      const snapshot = structuredClone(this.state);
      try {
        const result = await fn(snapshot);
        this.state = snapshot;
        this.saveToDisk();
        return result;
      } catch (err) {
        // Roll back completely on any error
        throw err;
      }
    });
    this.queue = task.catch(() => undefined);
    return task;
  }

  read(): DatabaseState {
    return structuredClone(this.state);
  }

  /**
   * Credits or adjusts a user balance atomically using strict integer IDR arithmetic.
   * Rejects negative resulting balances and duplicate transaction references.
   */
  creditBalanceAtomic(
    draft: DatabaseState,
    params: {
      userId: string;
      amount: number;
      type: TransactionRecord['type'];
      reference: string;
      description: string;
    }
  ): TransactionRecord {
    const intAmount = Math.trunc(params.amount);
    if (!Number.isSafeInteger(intAmount)) {
      throw new Error('Amount must be a safe integer in IDR.');
    }

    // Strict uniqueness check on reference to guarantee no double credit
    if (draft.transactions.some((t) => t.reference === params.reference)) {
      throw new Error('DUPLICATE_REFERENCE');
    }

    let balance = draft.balances.find((b) => b.userId === params.userId);
    if (!balance) {
      balance = {
        id: crypto.randomUUID(),
        userId: params.userId,
        availableBalance: 0,
        updatedAt: new Date().toISOString(),
      };
      draft.balances.push(balance);
    }

    const balanceBefore = Math.trunc(balance.availableBalance);
    const balanceAfter = balanceBefore + intAmount;
    if (balanceAfter < 0) {
      throw new Error('INSUFFICIENT_BALANCE');
    }

    const now = new Date().toISOString();
    balance.availableBalance = balanceAfter;
    balance.updatedAt = now;

    const tx: TransactionRecord = {
      id: crypto.randomUUID(),
      userId: params.userId,
      type: params.type,
      amount: intAmount,
      balanceBefore,
      balanceAfter,
      reference: params.reference,
      description: params.description,
      createdAt: now,
    };
    draft.transactions.unshift(tx);
    return tx;
  }
}

export const dbStore = new TransactionalStore();
