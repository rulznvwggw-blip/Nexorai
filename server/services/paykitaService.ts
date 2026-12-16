import crypto from 'node:crypto';
import { dbStore, type DepositRecord } from '../db/store.ts';

export interface PayKitaOrderResponse {
  id: string;
  reference?: string;
  status: 'pending' | 'paid' | 'expired' | 'cancelled' | string;
  base_amount: number;
  pay_amount: number;
  qris_string?: string;
  qr_code?: string;
  checkout_url?: string;
  expires_at?: string;
  paid_at?: string;
}

export class PayKitaService {
  getBaseUrl(): string {
    return (process.env.PAYKITA_API_BASE_URL || 'https://pay.digikita.id/api')
      .trim()
      .replace(/\/+$/, '');
  }

  isConfigured(): boolean {
    return Boolean((process.env.PAYKITA_API_KEY || '').trim());
  }

  isWebhookConfigured(): boolean {
    return Boolean((process.env.PAYKITA_WEBHOOK_SECRET || '').trim());
  }

  /**
   * Creates a live order on PayKita (POST /api/orders).
   * Never fabricates QRIS or pay_amount.
   */
  async createOrder(params: {
    baseAmount: number;
    reference: string;
    redirectUrl: string;
    webhookUrl: string;
    ttlSeconds: number;
  }): Promise<{ ok: boolean; order?: PayKitaOrderResponse; error?: string }> {
    const apiKey = (process.env.PAYKITA_API_KEY || '').trim();
    if (!apiKey) {
      return {
        ok: false,
        error:
          'PayKita API key (PAYKITA_API_KEY) belum dikonfigurasi pada server. Pembayaran belum aktif.',
      };
    }

    const endpoint = `${this.getBaseUrl()}/orders`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'content-type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          base_amount: Math.trunc(params.baseAmount),
          reference: params.reference,
          redirect_url: params.redirectUrl,
          webhook_url: params.webhookUrl,
          ttl_seconds: params.ttlSeconds,
        }),
        signal: controller.signal,
      });

      const raw = await response.json().catch(() => null);
      if (!response.ok || !raw) {
        return {
          ok: false,
          error: `PayKita returned HTTP ${response.status}`,
        };
      }

      const data = (raw as { data?: PayKitaOrderResponse }).data ?? (raw as PayKitaOrderResponse);
      if (!data || !data.id || typeof data.pay_amount !== 'number') {
        return {
          ok: false,
          error: 'PayKita response did not contain order id and pay_amount.',
        };
      }

      return { ok: true, order: data };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        error: isTimeout
          ? 'Permintaan ke PayKita timeout.'
          : 'Tidak dapat terhubung ke server PayKita.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Queries live order status from PayKita for reconciliation (GET /api/orders/:id).
   */
  async getOrderStatus(orderId: string): Promise<{ ok: boolean; order?: PayKitaOrderResponse; error?: string }> {
    const apiKey = (process.env.PAYKITA_API_KEY || '').trim();
    if (!apiKey) {
      return { ok: false, error: 'PAYKITA_API_KEY belum dikonfigurasi.' };
    }

    const endpoint = `${this.getBaseUrl()}/orders/${encodeURIComponent(orderId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      const raw = await response.json().catch(() => null);
      if (!response.ok || !raw) {
        return { ok: false, error: `PayKita status check HTTP ${response.status}` };
      }

      const data = (raw as { data?: PayKitaOrderResponse }).data ?? (raw as PayKitaOrderResponse);
      return { ok: true, order: data };
    } catch {
      return { ok: false, error: 'Gagal memeriksa status transaksi ke PayKita.' };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Verifies PayKita webhook signature using raw body Buffer and crypto.timingSafeEqual.
   * Formula: HMAC-SHA256(webhook_secret, timestamp + "." + raw_request_body)
   */
  verifyWebhookSignature(params: {
    timestamp: string;
    signature: string;
    rawBody: Buffer;
    secretOverride?: string;
  }): boolean {
    const secret = (params.secretOverride ?? process.env.PAYKITA_WEBHOOK_SECRET ?? '').trim();
    if (!secret || !params.timestamp || !params.signature || !Buffer.isBuffer(params.rawBody)) {
      return false;
    }

    const cleanSig = params.signature.replace(/^sha256=/i, '').trim().toLowerCase();
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(params.timestamp);
    hmac.update('.');
    hmac.update(params.rawBody);
    const expectedHex = hmac.digest('hex').toLowerCase();

    const sigBuf = Buffer.from(cleanSig, 'utf8');
    const expBuf = Buffer.from(expectedHex, 'utf8');
    if (sigBuf.length !== expBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(sigBuf, expBuf);
  }

  /**
   * Atomically settles a verified paid order exactly ONCE (idempotent).
   */
  async settlePaidOrder(params: {
    providerEventId: string;
    orderId: string | null;
    reference: string | null;
    eventType: string;
    paidAmount?: number;
    paidAt?: string;
    signatureVerified: boolean;
  }): Promise<{ status: 'processed' | 'duplicate' | 'not_found' | 'amount_mismatch' | 'rejected'; deposit?: DepositRecord }> {
    const now = new Date().toISOString();

    return dbStore.runTransaction((draft) => {
      // 1. Check duplicate provider event ID
      if (draft.paymentEvents.some((e) => e.providerEventId === params.providerEventId)) {
        return { status: 'duplicate' };
      }

      // 2. Locate matching deposit invoice
      const deposit = draft.deposits.find(
        (d) =>
          (params.reference && d.reference === params.reference) ||
          (params.orderId && d.paykitaOrderId === params.orderId)
      );

      if (!deposit) {
        draft.paymentEvents.unshift({
          id: crypto.randomUUID(),
          providerEventId: params.providerEventId,
          orderId: params.orderId,
          eventType: params.eventType,
          signatureVerified: params.signatureVerified,
          processingStatus: 'rejected',
          errorMessage: 'Invoice not found',
          receivedAt: now,
          processedAt: now,
        });
        return { status: 'not_found' };
      }

      // 3. Validate amount if provided
      if (
        typeof params.paidAmount === 'number' &&
        deposit.payAmount !== null &&
        Math.trunc(params.paidAmount) !== Math.trunc(deposit.payAmount)
      ) {
        draft.paymentEvents.unshift({
          id: crypto.randomUUID(),
          providerEventId: params.providerEventId,
          orderId: params.orderId,
          eventType: params.eventType,
          signatureVerified: params.signatureVerified,
          processingStatus: 'rejected',
          errorMessage: 'Payment amount mismatch',
          receivedAt: now,
          processedAt: now,
        });
        return { status: 'amount_mismatch' };
      }

      // 4. Prevent double-credit if invoice already paid
      if (deposit.status === 'paid') {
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
        return { status: 'duplicate', deposit };
      }

      // 5. Credit customer balance atomically using integer IDR baseAmount
      deposit.status = 'paid';
      deposit.paidAt = params.paidAt || now;
      deposit.updatedAt = now;

      dbStore.creditBalanceAtomic(draft, {
        userId: deposit.userId,
        amount: Math.trunc(deposit.baseAmount),
        type: 'deposit',
        reference: `deposit:${deposit.invoiceNumber}`,
        description: `PayKita QRIS Deposit (${deposit.invoiceNumber})`,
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

      return { status: 'processed', deposit };
    });
  }
}

export const paykitaService = new PayKitaService();
