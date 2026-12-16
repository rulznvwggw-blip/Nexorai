import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  dbStore,
  type VpsOrderRecord,
  type VpsOrderStatus,
  type VpsProductRecord,
  type VpsRenewalRecord,
  type VpsServiceRecord,
} from '../db/store.ts';

const CRED_KEY_FILE = path.resolve(process.cwd(), 'data', '.vps-cred-key');

function getEncryptionKey(): Buffer {
  const envSecret = (process.env.VPS_CREDENTIALS_SECRET || '').trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  const dir = path.dirname(CRED_KEY_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  if (fs.existsSync(CRED_KEY_FILE)) {
    const hex = fs.readFileSync(CRED_KEY_FILE, 'utf8').trim();
    if (hex.length === 64) {
      return Buffer.from(hex, 'hex');
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(CRED_KEY_FILE, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  return generated;
}

export interface EncryptedCredentialBundle {
  encryptedPayload: string;
  iv: string;
  authTag: string;
  keyVersion: string;
}

export interface VpsCredentialPayload {
  rootPassword: string;
  accessNote?: string;
}

export function encryptVpsCredential(payload: VpsCredentialPayload): EncryptedCredentialBundle {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedPayload: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: 'v1',
  };
}

export function decryptVpsCredential(bundle: {
  encryptedPayload: string;
  iv: string;
  authTag: string;
}): VpsCredentialPayload {
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(bundle.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(bundle.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(bundle.encryptedPayload, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8')) as VpsCredentialPayload;
}

export function toPublicProduct(p: VpsProductRecord) {
  return {
    id: p.id,
    categoryId: p.categoryId,
    categorySlug: p.categorySlug,
    slug: p.slug,
    name: p.name,
    cpuVcpu: p.cpuVcpu,
    ramGb: p.ramGb,
    storageGb: p.storageGb,
    ipType: p.ipType,
    bandwidthInfo: p.bandwidthInfo,
    osOptions: p.osOptions,
    windowsVersion: p.windowsVersion,
    location: p.location,
    providerName: p.providerName,
    sellPriceIdr: p.sellPriceIdr,
    durationDays: p.durationDays,
    stockCount: p.stockCount,
    badge: p.badge,
    isActive: p.isActive,
  };
}

export class VpsService {
  getCatalog(filters?: {
    category?: string;
    search?: string;
    maxPrice?: number;
    minRam?: number;
    minCpu?: number;
    location?: string;
  }) {
    const s = dbStore.read();
    const categories = [...s.vpsCategories].sort((a, b) => a.sortOrder - b.sortOrder);

    let products = s.vpsProducts.filter((p) => p.isActive);
    if (filters?.category && filters.category !== 'all') {
      products = products.filter((p) => p.categorySlug === filters.category);
    }
    if (filters?.search) {
      const q = filters.search.trim().toLowerCase();
      if (q) {
        products = products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.ipType.toLowerCase().includes(q) ||
            (p.location || '').toLowerCase().includes(q) ||
            p.osOptions.some((os) => os.toLowerCase().includes(q))
        );
      }
    }
    if (typeof filters?.maxPrice === 'number' && Number.isFinite(filters.maxPrice)) {
      products = products.filter((p) => p.sellPriceIdr <= filters.maxPrice!);
    }
    if (typeof filters?.minRam === 'number' && Number.isFinite(filters.minRam)) {
      products = products.filter((p) => p.ramGb >= filters.minRam!);
    }
    if (typeof filters?.minCpu === 'number' && Number.isFinite(filters.minCpu)) {
      products = products.filter((p) => p.cpuVcpu >= filters.minCpu!);
    }
    if (filters?.location && filters.location !== 'all') {
      products = products.filter((p) => (p.location || '') === filters.location);
    }

    const locations = Array.from(
      new Set(
        s.vpsProducts
          .filter((p) => p.isActive && p.location)
          .map((p) => p.location!)
      )
    );

    const activeByCategory = new Map<string, number>();
    for (const p of s.vpsProducts) {
      if (p.isActive) {
        activeByCategory.set(p.categorySlug, (activeByCategory.get(p.categorySlug) || 0) + 1);
      }
    }

    return {
      categories: categories.map((c) => ({
        ...c,
        activeProductCount: activeByCategory.get(c.slug) || 0,
      })),
      products: products.map(toPublicProduct),
      locations,
    };
  }

  getProductById(productId: string): VpsProductRecord | undefined {
    return dbStore.read().vpsProducts.find((p) => p.id === productId);
  }

  /**
   * Creates an internal VPS order with immutable price snapshot.
   * Never trusts frontend price!
   */
  async createOrder(params: {
    userId: string;
    productId: string;
    serviceName: string;
    requestedOs: string;
    requestedUsername: string;
    requestedAuthMethod: 'password' | 'ssh_key';
    requestedSshPublicKey?: string | null;
    customerNote?: string | null;
    durationMonths: number;
  }): Promise<VpsOrderRecord> {
    const months = Math.max(1, Math.min(12, Math.trunc(params.durationMonths)));
    const now = new Date().toISOString();

    return dbStore.runTransaction((draft) => {
      const product = draft.vpsProducts.find((p) => p.id === params.productId && p.isActive);
      if (!product) {
        throw new Error('PRODUCT_NOT_AVAILABLE');
      }
      if (product.stockCount !== null && product.stockCount <= 0) {
        throw new Error('OUT_OF_STOCK');
      }
      if (product.osOptions.length > 0 && !product.osOptions.includes(params.requestedOs)) {
        throw new Error('INVALID_OS');
      }

      const orderNumber = `VPS-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const totalPriceIdr = Math.trunc(product.sellPriceIdr) * months;
      const durationDays = Math.trunc(product.durationDays) * months;

      const order: VpsOrderRecord = {
        id: crypto.randomUUID(),
        orderNumber,
        userId: params.userId,
        productId: product.id,
        serviceName: params.serviceName.trim(),
        requestedOs: params.requestedOs,
        requestedUsername: params.requestedUsername.trim(),
        requestedAuthMethod: params.requestedAuthMethod,
        requestedSshPublicKey:
          params.requestedAuthMethod === 'ssh_key'
            ? (params.requestedSshPublicKey || '').trim() || null
            : null,
        customerNote: (params.customerNote || '').trim() || null,
        durationDays,
        snapshotProductName: product.name,
        snapshotCategorySlug: product.categorySlug,
        snapshotCpuVcpu: product.cpuVcpu,
        snapshotRamGb: product.ramGb,
        snapshotStorageGb: product.storageGb,
        snapshotIpType: product.ipType,
        snapshotBaseCostIdr: Math.trunc(product.baseCostIdr) * months,
        snapshotIpAddonCostIdr: Math.trunc(product.ipAddonCostIdr) * months,
        snapshotMarkupIdr: Math.trunc(product.markupIdr) * months,
        snapshotTotalPriceIdr: totalPriceIdr,
        paymentStatus: 'UNPAID',
        paykitaOrderId: null,
        paykitaReference: orderNumber,
        paykitaPayAmount: null,
        qrisString: null,
        checkoutUrl: null,
        paymentExpiresAt: null,
        paidAt: null,
        status: 'UNPAID',
        adminInternalNote: null,
        rejectionReason: null,
        createdAt: now,
        updatedAt: now,
      };

      draft.vpsOrders.unshift(order);
      draft.vpsActivationLogs.unshift({
        id: crypto.randomUUID(),
        orderId: order.id,
        serviceId: null,
        action: 'ORDER_CREATED',
        previousStatus: null,
        newStatus: 'UNPAID',
        actorId: params.userId,
        note: `Order created for ${product.name} (${durationDays} hari)`,
        createdAt: now,
      });

      return order;
    });
  }

  async attachPaykitaInvoiceToOrder(params: {
    orderId: string;
    paykitaOrderId: string;
    payAmount: number;
    qrisString?: string | null;
    checkoutUrl?: string | null;
    expiresAt?: string | null;
  }): Promise<VpsOrderRecord> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const order = draft.vpsOrders.find((o) => o.id === params.orderId);
      if (!order) throw new Error('ORDER_NOT_FOUND');
      order.paykitaOrderId = params.paykitaOrderId;
      order.paykitaPayAmount = Math.trunc(params.payAmount);
      order.qrisString = params.qrisString || null;
      order.checkoutUrl = params.checkoutUrl || null;
      order.paymentExpiresAt = params.expiresAt || null;
      order.updatedAt = now;
      return order;
    });
  }

  /**
   * Idempotent webhook settlement for VPS orders & renewals.
   * CRITICAL: NEVER automatically provisions or activates a VPS!
   * Sets status to PAID_PENDING_ACTIVATION (order) or PAID_PENDING_ADMIN (renewal).
   */
  async settlePaykitaWebhook(params: {
    providerEventId: string;
    orderId: string | null;
    reference: string | null;
    eventType: string;
    paidAmount?: number;
    paidAt?: string;
    signatureVerified: boolean;
  }): Promise<{
    handled: boolean;
    kind?: 'vps_order' | 'vps_renewal';
    status: 'processed' | 'duplicate' | 'not_found' | 'amount_mismatch';
  }> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      if (draft.paymentEvents.some((e) => e.providerEventId === params.providerEventId)) {
        return { handled: true, status: 'duplicate' };
      }

      const vpsOrder = draft.vpsOrders.find(
        (o) =>
          (params.reference && o.paykitaReference === params.reference) ||
          (params.orderId && o.paykitaOrderId === params.orderId)
      );

      if (vpsOrder) {
        const expectedAmount =
          vpsOrder.paykitaPayAmount !== null
            ? Math.trunc(vpsOrder.paykitaPayAmount)
            : Math.trunc(vpsOrder.snapshotTotalPriceIdr);
        if (typeof params.paidAmount === 'number' && Math.trunc(params.paidAmount) !== expectedAmount) {
          draft.paymentEvents.unshift({
            id: crypto.randomUUID(),
            providerEventId: params.providerEventId,
            orderId: params.orderId,
            eventType: params.eventType,
            signatureVerified: params.signatureVerified,
            processingStatus: 'rejected',
            errorMessage: 'VPS order payment amount mismatch',
            receivedAt: now,
            processedAt: now,
          });
          return { handled: true, kind: 'vps_order', status: 'amount_mismatch' };
        }

        if (vpsOrder.paymentStatus === 'PAID') {
          draft.paymentEvents.unshift({
            id: crypto.randomUUID(),
            providerEventId: params.providerEventId,
            orderId: params.orderId,
            eventType: params.eventType,
            signatureVerified: params.signatureVerified,
            processingStatus: 'duplicate',
            errorMessage: null,
            receivedAt: now,
            processedAt: now,
          });
          return { handled: true, kind: 'vps_order', status: 'duplicate' };
        }

        const prevStatus = vpsOrder.status;
        vpsOrder.paymentStatus = 'PAID';
        vpsOrder.paidAt = params.paidAt || now;
        vpsOrder.status = 'PAID_PENDING_ACTIVATION'; // MANUAL ADMIN ACTIVATION ONLY
        vpsOrder.updatedAt = now;

        draft.vpsActivationLogs.unshift({
          id: crypto.randomUUID(),
          orderId: vpsOrder.id,
          serviceId: null,
          action: 'PAYMENT_VERIFIED',
          previousStatus: prevStatus,
          newStatus: 'PAID_PENDING_ACTIVATION',
          actorId: null,
          note: 'Pembayaran PayKita sah. Menunggu aktivasi manual oleh admin.',
          createdAt: now,
        });

        draft.vpsNotifications.unshift({
          id: crypto.randomUUID(),
          userId: vpsOrder.userId,
          title: 'Pembayaran VPS Berhasil',
          message: `Pembayaran untuk ${vpsOrder.orderNumber} (${vpsOrder.snapshotProductName}) telah diterima. Pesanan VPS Anda sedang menunggu aktivasi manual oleh admin.`,
          relatedOrderId: vpsOrder.id,
          relatedServiceId: null,
          isRead: false,
          createdAt: now,
        });

        draft.paymentEvents.unshift({
          id: crypto.randomUUID(),
          providerEventId: params.providerEventId,
          orderId: params.orderId,
          eventType: params.eventType,
          signatureVerified: params.signatureVerified,
          processingStatus: 'processed',
          errorMessage: null,
          receivedAt: now,
          processedAt: now,
        });

        return { handled: true, kind: 'vps_order', status: 'processed' };
      }

      const renewal = draft.vpsRenewals.find(
        (r) =>
          (params.reference && r.paykitaReference === params.reference) ||
          (params.orderId && r.paykitaOrderId === params.orderId)
      );

      if (renewal) {
        const expectedAmount =
          renewal.paykitaPayAmount !== null
            ? Math.trunc(renewal.paykitaPayAmount)
            : Math.trunc(renewal.snapshotPriceIdr);
        if (typeof params.paidAmount === 'number' && Math.trunc(params.paidAmount) !== expectedAmount) {
          draft.paymentEvents.unshift({
            id: crypto.randomUUID(),
            providerEventId: params.providerEventId,
            orderId: params.orderId,
            eventType: params.eventType,
            signatureVerified: params.signatureVerified,
            processingStatus: 'rejected',
            errorMessage: 'VPS renewal payment amount mismatch',
            receivedAt: now,
            processedAt: now,
          });
          return { handled: true, kind: 'vps_renewal', status: 'amount_mismatch' };
        }

        if (renewal.paymentStatus === 'PAID') {
          draft.paymentEvents.unshift({
            id: crypto.randomUUID(),
            providerEventId: params.providerEventId,
            orderId: params.orderId,
            eventType: params.eventType,
            signatureVerified: params.signatureVerified,
            processingStatus: 'duplicate',
            errorMessage: null,
            receivedAt: now,
            processedAt: now,
          });
          return { handled: true, kind: 'vps_renewal', status: 'duplicate' };
        }

        renewal.paymentStatus = 'PAID';
        renewal.paidAt = params.paidAt || now;
        renewal.status = 'PAID_PENDING_ADMIN'; // MANUAL ADMIN RENEWAL ONLY
        renewal.updatedAt = now;

        draft.vpsNotifications.unshift({
          id: crypto.randomUUID(),
          userId: renewal.userId,
          title: 'Pembayaran Perpanjangan VPS Diterima',
          message: `Pembayaran invoice ${renewal.invoiceNumber} berhasil. Menunggu admin memproses perpanjangan masa aktif secara manual.`,
          relatedOrderId: null,
          relatedServiceId: renewal.serviceId,
          isRead: false,
          createdAt: now,
        });

        draft.paymentEvents.unshift({
          id: crypto.randomUUID(),
          providerEventId: params.providerEventId,
          orderId: params.orderId,
          eventType: params.eventType,
          signatureVerified: params.signatureVerified,
          processingStatus: 'processed',
          errorMessage: null,
          receivedAt: now,
          processedAt: now,
        });

        return { handled: true, kind: 'vps_renewal', status: 'processed' };
      }

      return { handled: false, status: 'not_found' };
    });
  }

  /**
   * Manual Admin Activation: validates order state, prevents double activation,
   * encrypts root password with AES-256-GCM, and sets order status -> ACTIVE.
   */
  async activateOrderManually(params: {
    orderId: string;
    adminId: string;
    providerName: string;
    providerVpsId: string;
    ipAddress: string;
    sshPort: number;
    username: string;
    rootPassword: string;
    operatingSystem: string;
    activatedAt?: string;
    expiresAt: string;
    customerNote?: string;
    accessNote?: string;
  }): Promise<VpsServiceRecord> {
    const now = new Date().toISOString();
    const activatedAt = params.activatedAt || now;
    const encrypted = encryptVpsCredential({
      rootPassword: params.rootPassword,
      accessNote: params.accessNote,
    });

    return dbStore.runTransaction((draft) => {
      const order = draft.vpsOrders.find((o) => o.id === params.orderId);
      if (!order) throw new Error('ORDER_NOT_FOUND');
      if (draft.vpsServices.some((s) => s.orderId === order.id)) {
        throw new Error('ALREADY_ACTIVATED');
      }
      if (order.paymentStatus !== 'PAID') {
        throw new Error('ORDER_NOT_PAID');
      }
      if (order.status === 'ACTIVE') {
        throw new Error('ALREADY_ACTIVATED');
      }

      const prevStatus = order.status;
      const service: VpsServiceRecord = {
        id: crypto.randomUUID(),
        orderId: order.id,
        userId: order.userId,
        productId: order.productId,
        serviceName: order.serviceName,
        providerName: params.providerName.trim(),
        providerVpsId: params.providerVpsId.trim(),
        ipAddress: params.ipAddress.trim(),
        sshPort: Math.trunc(params.sshPort),
        username: params.username.trim(),
        operatingSystem: params.operatingSystem.trim(),
        status: 'ACTIVE',
        customerNote: (params.customerNote || '').trim() || null,
        activatedAt,
        expiresAt: params.expiresAt,
        activatedBy: params.adminId,
        createdAt: now,
        updatedAt: now,
      };

      draft.vpsServices.unshift(service);
      draft.vpsCredentials.unshift({
        id: crypto.randomUUID(),
        serviceId: service.id,
        encryptedPayload: encrypted.encryptedPayload,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        updatedBy: params.adminId,
        createdAt: now,
        updatedAt: now,
      });

      order.status = 'ACTIVE';
      order.updatedAt = now;

      draft.vpsActivationLogs.unshift({
        id: crypto.randomUUID(),
        orderId: order.id,
        serviceId: service.id,
        action: 'MANUAL_ACTIVATED',
        previousStatus: prevStatus,
        newStatus: 'ACTIVE',
        actorId: params.adminId,
        note: `VPS diaktifkan manual (${service.providerName} / ${service.providerVpsId})`,
        createdAt: now,
      });

      draft.vpsAdminLogs.unshift({
        id: crypto.randomUUID(),
        adminId: params.adminId,
        action: 'activate_vps_order',
        targetType: 'vps_order',
        targetId: order.id,
        reason: 'Aktivasi manual VPS oleh admin',
        metadata: {
          serviceId: service.id,
          providerName: service.providerName,
          providerVpsId: service.providerVpsId,
          ipAddress: service.ipAddress,
          sshPort: service.sshPort,
          // NEVER log passwords or encrypted credentials
        },
        createdAt: now,
      });

      draft.vpsNotifications.unshift({
        id: crypto.randomUUID(),
        userId: order.userId,
        title: 'VPS Anda Sudah Aktif',
        message: `Pesanan ${order.orderNumber} (${service.serviceName}) telah diaktifkan oleh admin. IP: ${service.ipAddress}, Port: ${service.sshPort}. Silakan cek menu My VPS.`,
        relatedOrderId: order.id,
        relatedServiceId: service.id,
        isRead: false,
        createdAt: now,
      });

      return service;
    });
  }

  async updateOrderStatus(params: {
    orderId: string;
    adminId: string;
    status: VpsOrderStatus;
    adminInternalNote?: string;
    rejectionReason?: string;
  }): Promise<VpsOrderRecord> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const order = draft.vpsOrders.find((o) => o.id === params.orderId);
      if (!order) throw new Error('ORDER_NOT_FOUND');
      const prevStatus = order.status;
      order.status = params.status;
      if (params.adminInternalNote !== undefined) {
        order.adminInternalNote = params.adminInternalNote.trim() || null;
      }
      if (params.rejectionReason !== undefined) {
        order.rejectionReason = params.rejectionReason.trim() || null;
      }
      order.updatedAt = now;

      draft.vpsActivationLogs.unshift({
        id: crypto.randomUUID(),
        orderId: order.id,
        serviceId: null,
        action: 'STATUS_UPDATED',
        previousStatus: prevStatus,
        newStatus: params.status,
        actorId: params.adminId,
        note: params.rejectionReason || params.adminInternalNote || `Status changed to ${params.status}`,
        createdAt: now,
      });

      draft.vpsAdminLogs.unshift({
        id: crypto.randomUUID(),
        adminId: params.adminId,
        action: 'update_vps_order_status',
        targetType: 'vps_order',
        targetId: order.id,
        reason: params.rejectionReason || params.adminInternalNote || null,
        metadata: { previousStatus: prevStatus, newStatus: params.status },
        createdAt: now,
      });

      if (params.status === 'REJECTED') {
        draft.vpsNotifications.unshift({
          id: crypto.randomUUID(),
          userId: order.userId,
          title: 'Pesanan VPS Ditolak',
          message: `Pesanan ${order.orderNumber} ditolak oleh admin. Alasan: ${order.rejectionReason || 'Tidak disebutkan'}.`,
          relatedOrderId: order.id,
          relatedServiceId: null,
          isRead: false,
          createdAt: now,
        });
      }

      return order;
    });
  }

  getCustomerDashboard(userId: string) {
    const s = dbStore.read();
    const orders = s.vpsOrders.filter((o) => o.userId === userId);
    const services = s.vpsServices
      .filter((svc) => svc.userId === userId)
      .map((svc) => {
        const order = orders.find((o) => o.id === svc.orderId);
        const renewals = s.vpsRenewals.filter((r) => r.serviceId === svc.id && r.userId === userId);
        return {
          ...svc,
          specs: order
            ? {
                productName: order.snapshotProductName,
                categorySlug: order.snapshotCategorySlug,
                cpuVcpu: order.snapshotCpuVcpu,
                ramGb: order.snapshotRamGb,
                storageGb: order.snapshotStorageGb,
                ipType: order.snapshotIpType,
                paidAmountIdr: order.snapshotTotalPriceIdr,
              }
            : null,
          renewals,
        };
      });
    const notifications = s.vpsNotifications.filter((n) => n.userId === userId).slice(0, 20);
    return { orders, services, notifications };
  }

  getServiceCredentials(params: { serviceId: string; requesterId: string; isAdmin: boolean }) {
    const s = dbStore.read();
    const service = s.vpsServices.find((svc) => svc.id === params.serviceId);
    if (!service) throw new Error('SERVICE_NOT_FOUND');
    if (service.userId !== params.requesterId && !params.isAdmin) {
      throw new Error('FORBIDDEN');
    }
    const cred = s.vpsCredentials.find((c) => c.serviceId === service.id);
    if (!cred) throw new Error('CREDENTIALS_NOT_FOUND');
    return decryptVpsCredential(cred);
  }

  async createRenewal(params: { userId: string; serviceId: string; durationMonths?: number }): Promise<VpsRenewalRecord> {
    const months = Math.max(1, Math.min(12, Math.trunc(params.durationMonths ?? 1)));
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const service = draft.vpsServices.find(
        (svc) => svc.id === params.serviceId && svc.userId === params.userId
      );
      if (!service) throw new Error('SERVICE_NOT_FOUND');
      const product = draft.vpsProducts.find((p) => p.id === service.productId);
      const order = draft.vpsOrders.find((o) => o.id === service.orderId);
      const unitPrice = product
        ? Math.trunc(product.sellPriceIdr)
        : Math.trunc(order?.snapshotTotalPriceIdr || 0);
      if (unitPrice <= 0) throw new Error('INVALID_RENEWAL_PRICE');

      const invoiceNumber = `REN-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const renewal: VpsRenewalRecord = {
        id: crypto.randomUUID(),
        serviceId: service.id,
        userId: params.userId,
        invoiceNumber,
        durationDays: 30 * months,
        snapshotPriceIdr: unitPrice * months,
        paymentStatus: 'UNPAID',
        paykitaOrderId: null,
        paykitaReference: invoiceNumber,
        paykitaPayAmount: null,
        qrisString: null,
        checkoutUrl: null,
        paymentExpiresAt: null,
        paidAt: null,
        status: 'UNPAID',
        previousExpiresAt: service.expiresAt,
        newExpiresAt: null,
        adminNote: null,
        processedBy: null,
        processedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      draft.vpsRenewals.unshift(renewal);
      return renewal;
    });
  }

  async attachPaykitaInvoiceToRenewal(params: {
    renewalId: string;
    paykitaOrderId: string;
    payAmount: number;
    qrisString?: string | null;
    checkoutUrl?: string | null;
    expiresAt?: string | null;
  }): Promise<VpsRenewalRecord> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const renewal = draft.vpsRenewals.find((r) => r.id === params.renewalId);
      if (!renewal) throw new Error('RENEWAL_NOT_FOUND');
      renewal.paykitaOrderId = params.paykitaOrderId;
      renewal.paykitaPayAmount = Math.trunc(params.payAmount);
      renewal.qrisString = params.qrisString || null;
      renewal.checkoutUrl = params.checkoutUrl || null;
      renewal.paymentExpiresAt = params.expiresAt || null;
      renewal.updatedAt = now;
      return renewal;
    });
  }

  async completeRenewalManually(params: {
    renewalId: string;
    adminId: string;
    newExpiresAt: string;
    adminNote?: string;
  }) {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const renewal = draft.vpsRenewals.find((r) => r.id === params.renewalId);
      if (!renewal) throw new Error('RENEWAL_NOT_FOUND');
      if (renewal.paymentStatus !== 'PAID') throw new Error('RENEWAL_NOT_PAID');
      if (renewal.status === 'COMPLETED') throw new Error('ALREADY_COMPLETED');

      const service = draft.vpsServices.find((svc) => svc.id === renewal.serviceId);
      if (!service) throw new Error('SERVICE_NOT_FOUND');

      renewal.status = 'COMPLETED';
      renewal.newExpiresAt = params.newExpiresAt;
      renewal.adminNote = (params.adminNote || '').trim() || null;
      renewal.processedBy = params.adminId;
      renewal.processedAt = now;
      renewal.updatedAt = now;

      service.expiresAt = params.newExpiresAt;
      service.status = 'ACTIVE';
      service.updatedAt = now;

      draft.vpsActivationLogs.unshift({
        id: crypto.randomUUID(),
        orderId: service.orderId,
        serviceId: service.id,
        action: 'MANUAL_RENEWAL_COMPLETED',
        previousStatus: renewal.previousExpiresAt,
        newStatus: params.newExpiresAt,
        actorId: params.adminId,
        note: params.adminNote || 'Perpanjangan manual selesai oleh admin',
        createdAt: now,
      });

      draft.vpsAdminLogs.unshift({
        id: crypto.randomUUID(),
        adminId: params.adminId,
        action: 'complete_vps_renewal',
        targetType: 'vps_renewal',
        targetId: renewal.id,
        reason: params.adminNote || null,
        metadata: { serviceId: service.id, newExpiresAt: params.newExpiresAt },
        createdAt: now,
      });

      draft.vpsNotifications.unshift({
        id: crypto.randomUUID(),
        userId: renewal.userId,
        title: 'Perpanjangan VPS Selesai',
        message: `Masa aktif ${service.serviceName} telah diperpanjang hingga ${new Date(params.newExpiresAt).toLocaleDateString('id-ID')}.`,
        relatedOrderId: null,
        relatedServiceId: service.id,
        isRead: false,
        createdAt: now,
      });

      return { renewal, service };
    });
  }

  getAdminOverview() {
    const s = dbStore.read();
    const userMap = new Map(s.users.map((u) => [u.id, { id: u.id, email: u.email, displayName: u.displayName }]));
    return {
      categories: [...s.vpsCategories].sort((a, b) => a.sortOrder - b.sortOrder),
      products: s.vpsProducts,
      orders: s.vpsOrders.map((o) => ({
        ...o,
        customer: userMap.get(o.userId) || null,
      })),
      services: s.vpsServices.map((svc) => ({
        ...svc,
        customer: userMap.get(svc.userId) || null,
      })),
      renewals: s.vpsRenewals.map((r) => ({
        ...r,
        customer: userMap.get(r.userId) || null,
      })),
      activationLogs: s.vpsActivationLogs.slice(0, 100),
      adminLogs: s.vpsAdminLogs.slice(0, 100),
    };
  }

  async createOrUpdateProduct(params: {
    id?: string;
    adminId: string;
    categorySlug: string;
    name: string;
    cpuVcpu: number;
    ramGb: number;
    storageGb: number;
    ipType: string;
    bandwidthInfo: string;
    osOptions: string[];
    windowsVersion?: string | null;
    location?: string | null;
    providerName?: string | null;
    baseCostIdr: number;
    ipAddonCostIdr: number;
    markupIdr: number;
    durationDays: number;
    stockCount: number | null;
    badge: 'POPULER' | 'HEMAT' | null;
    isActive: boolean;
  }): Promise<VpsProductRecord> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const cat = draft.vpsCategories.find((c) => c.slug === params.categorySlug);
      if (!cat) throw new Error('CATEGORY_NOT_FOUND');

      // Enforce Windows RDP verification rules before activation
      if (params.categorySlug === 'windows-rdp' && params.isActive) {
        if (
          !params.windowsVersion?.trim() ||
          !params.location?.trim() ||
          !params.providerName?.trim() ||
          params.baseCostIdr <= 0
        ) {
          throw new Error('WINDOWS_RDP_INCOMPLETE');
        }
      }

      const sellPriceIdr =
        Math.trunc(params.baseCostIdr) +
        Math.trunc(params.ipAddonCostIdr) +
        Math.trunc(params.markupIdr);

      let product: VpsProductRecord;
      if (params.id) {
        const existing = draft.vpsProducts.find((p) => p.id === params.id);
        if (!existing) throw new Error('PRODUCT_NOT_FOUND');
        existing.categoryId = cat.id;
        existing.categorySlug = cat.slug;
        existing.name = params.name.trim();
        existing.cpuVcpu = Math.trunc(params.cpuVcpu);
        existing.ramGb = params.ramGb;
        existing.storageGb = Math.trunc(params.storageGb);
        existing.ipType = params.ipType.trim();
        existing.bandwidthInfo = params.bandwidthInfo.trim();
        existing.osOptions = params.osOptions;
        existing.windowsVersion = params.windowsVersion?.trim() || null;
        existing.location = params.location?.trim() || null;
        existing.providerName = params.providerName?.trim() || null;
        existing.baseCostIdr = Math.trunc(params.baseCostIdr);
        existing.ipAddonCostIdr = Math.trunc(params.ipAddonCostIdr);
        existing.markupIdr = Math.trunc(params.markupIdr);
        existing.sellPriceIdr = sellPriceIdr;
        existing.durationDays = Math.trunc(params.durationDays);
        existing.stockCount = params.stockCount;
        existing.badge = params.badge;
        existing.isActive = params.isActive;
        existing.updatedAt = now;
        product = existing;
      } else {
        const slug = `${params.categorySlug}-${params.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
        product = {
          id: `vps-prod-${crypto.randomUUID().slice(0, 8)}`,
          categoryId: cat.id,
          categorySlug: cat.slug,
          slug,
          name: params.name.trim(),
          cpuVcpu: Math.trunc(params.cpuVcpu),
          ramGb: params.ramGb,
          storageGb: Math.trunc(params.storageGb),
          ipType: params.ipType.trim(),
          bandwidthInfo: params.bandwidthInfo.trim(),
          osOptions: params.osOptions,
          windowsVersion: params.windowsVersion?.trim() || null,
          location: params.location?.trim() || null,
          providerName: params.providerName?.trim() || null,
          baseCostIdr: Math.trunc(params.baseCostIdr),
          ipAddonCostIdr: Math.trunc(params.ipAddonCostIdr),
          markupIdr: Math.trunc(params.markupIdr),
          sellPriceIdr,
          durationDays: Math.trunc(params.durationDays),
          stockCount: params.stockCount,
          badge: params.badge,
          isActive: params.isActive,
          createdAt: now,
          updatedAt: now,
        };
        draft.vpsProducts.push(product);
      }

      // Sync category availability strictly based on whether it has active products
      const hasActive = draft.vpsProducts.some((p) => p.categorySlug === cat.slug && p.isActive);
      cat.isAvailable = hasActive;
      cat.updatedAt = now;

      draft.vpsAdminLogs.unshift({
        id: crypto.randomUUID(),
        adminId: params.adminId,
        action: params.id ? 'update_vps_product' : 'create_vps_product',
        targetType: 'vps_product',
        targetId: product.id,
        reason: null,
        metadata: {
          name: product.name,
          categorySlug: product.categorySlug,
          baseCostIdr: product.baseCostIdr,
          ipAddonCostIdr: product.ipAddonCostIdr,
          markupIdr: product.markupIdr,
          sellPriceIdr: product.sellPriceIdr,
          isActive: product.isActive,
        },
        createdAt: now,
      });

      return product;
    });
  }
}

export const vpsService = new VpsService();
