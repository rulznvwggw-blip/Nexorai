import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { dbStore } from './server/db/store.ts';
import { upstreamGatewayService } from './server/services/upstreamGatewayService.ts';
import { modelCatalogService } from './server/services/modelCatalogService.ts';
import { providerService } from './server/services/providerService.ts';
import { modelSyncService } from './server/services/modelSyncService.ts';
import { authService } from './server/services/authService.ts';
import { apiKeyService } from './server/services/apiKeyService.ts';
import { paykitaService } from './server/services/paykitaService.ts';
import { emailService } from './server/services/emailService.ts';
import { pricingService } from './server/services/pricingService.ts';
import { vpsService } from './server/services/vpsService.ts';
import {
  clearSessionCookie,
  parseCookieHeader,
  requireAdmin,
  requireAuth,
  requireCustomerApiKey,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyCsrfOrigin,
  type AuthenticatedRequest,
} from './server/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// ---- PayKita Webhook MUST read raw body BEFORE express.json() ----
app.post(
  '/webhook/paykita',
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req: Request, res: Response) => {
    const timestamp = String(req.headers['x-paykita-timestamp'] || '');
    const signature = String(req.headers['x-paykita-signature'] || '');
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('', 'utf8');

    const signatureValid = paykitaService.verifyWebhookSignature({
      timestamp,
      signature,
      rawBody,
    });

    if (!signatureValid) {
      await dbStore.runTransaction((draft) => {
        draft.paymentEvents.unshift({
          id: crypto.randomUUID(),
          providerEventId: `invalid:${timestamp}:${crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 16)}`,
          orderId: null,
          eventType: 'unknown',
          signatureVerified: false,
          processingStatus: 'rejected',
          errorMessage: 'Invalid or missing webhook signature',
          receivedAt: new Date().toISOString(),
          processedAt: new Date().toISOString(),
        });
      });
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }

    const eventType = String(payload.event || payload.type || '');
    const eventData = (payload.data && typeof payload.data === 'object'
      ? payload.data
      : payload) as Record<string, unknown>;

    const providerEventId = String(
      payload.id || payload.event_id || `${eventType}:${eventData.id || eventData.reference || timestamp}`
    );
    const orderId = eventData.id ? String(eventData.id) : eventData.order_id ? String(eventData.order_id) : null;
    const reference = eventData.reference ? String(eventData.reference) : null;
    const paidAmount =
      typeof eventData.pay_amount === 'number'
        ? eventData.pay_amount
        : typeof eventData.amount === 'number'
          ? eventData.amount
          : undefined;
    const paidAt = typeof eventData.paid_at === 'string' ? eventData.paid_at : undefined;

    if (eventType !== 'order.paid' && eventData.status !== 'paid') {
      await dbStore.runTransaction((draft) => {
        if (!draft.paymentEvents.some((e) => e.providerEventId === providerEventId)) {
          draft.paymentEvents.unshift({
            id: crypto.randomUUID(),
            providerEventId,
            orderId,
            eventType: eventType || 'ignored',
            signatureVerified: true,
            processingStatus: 'processed',
            errorMessage: null,
            receivedAt: new Date().toISOString(),
            processedAt: new Date().toISOString(),
          });
        }
      });
      return res.status(200).json({ received: true, status: 'ignored' });
    }

    // Check VPS orders & renewals first (NEVER auto-activates; transitions to PAID_PENDING_ACTIVATION / PAID_PENDING_ADMIN)
    const vpsResult = await vpsService.settlePaykitaWebhook({
      providerEventId,
      orderId,
      reference,
      eventType: 'order.paid',
      paidAmount,
      paidAt,
      signatureVerified: true,
    });

    if (vpsResult.handled) {
      if (vpsResult.status === 'processed' || vpsResult.status === 'duplicate') {
        return res.status(200).json({ received: true, status: vpsResult.status, kind: vpsResult.kind });
      }
      return res.status(422).json({ received: false, status: vpsResult.status, kind: vpsResult.kind });
    }

    const result = await paykitaService.settlePaidOrder({
      providerEventId,
      orderId,
      reference,
      eventType: 'order.paid',
      paidAmount,
      paidAt,
      signatureVerified: true,
    });

    if (result.status === 'processed' || result.status === 'duplicate') {
      return res.status(200).json({ received: true, status: result.status });
    }
    return res.status(422).json({ received: false, status: result.status });
  }
);

// Standard JSON parser for all other routes
app.use(express.json({ limit: '256kb' }));
app.use('/api', verifyCsrfOrigin);

// Rate limiting
function createRateLimiter(windowMs: number, maxRequests: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      return res.status(429).json({
        error: { message: 'Too many requests. Please slow down.', type: 'rate_limit_error' },
      });
    }
    return next();
  };
}

const apiLimiter = createRateLimiter(60_000, 120);
const loginLimiter = createRateLimiter(15 * 60_000, 20);
app.use('/api', apiLimiter);
app.use('/v1', apiLimiter);

// ---- Schemas ----
const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(100),
});

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().optional(),
});

const createKeySchema = z.object({
  name: z.string().min(1).max(80),
  usageLimitIdr: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
});

const createDepositSchema = z.object({
  amount: z.number().int().min(1000).max(100_000_000),
});

const nullablePrice = z.number().finite().min(0).max(1_000_000_000).nullable().optional();
const updateModelSchema = z.object({
  enabled: z.boolean().optional(),
  providerInputCostPer1M: nullablePrice,
  providerOutputCostPer1M: nullablePrice,
  customerInputPricePer1M: nullablePrice,
  customerOutputPricePer1M: nullablePrice,
  profitMarginPercent: z.number().finite().min(0).max(1000).nullable().optional(),
});

const adjustBalanceSchema = z.object({
  amount: z.number().int().min(-100_000_000).max(100_000_000).refine((v) => v !== 0),
  reason: z.string().min(3).max(240),
});

const settingsSchema = z.object({
  minimumDepositIdr: z.number().int().min(1000).max(10_000_000).optional(),
  minimumRequestBalanceIdr: z.number().int().min(0).max(1_000_000).optional(),
  defaultTtlSeconds: z.number().int().min(60).max(86400).optional(),
});

const calculatorEstimateSchema = z.object({
  modelId: z.string().min(1).max(200),
  budgetIdr: z.number().finite().min(0).max(1_000_000_000),
  mode: z.enum(['input', 'output', 'mixed']),
  inputSharePercent: z.number().finite().min(0).max(100).optional(),
});

const calculatorCompareSchema = z.object({
  modelIds: z.array(z.string().min(1).max(200)).min(1).max(12),
  budgetIdr: z.number().finite().min(0).max(1_000_000_000),
  mode: z.enum(['input', 'output', 'mixed']),
  inputSharePercent: z.number().finite().min(0).max(100).optional(),
});

const globalPricingSchema = z.object({
  baseInputPricePer1M: z.number().finite().min(1).max(100_000_000),
  baseOutputPricePer1M: z.number().finite().min(1).max(100_000_000),
  defaultMarginPercent: z.number().finite().min(0).max(1000).default(0),
  reason: z.string().max(240).optional(),
});

const modelOverrideSchema = z.object({
  inputPricePer1M: z.number().finite().min(1).max(100_000_000),
  outputPricePer1M: z.number().finite().min(1).max(100_000_000),
  marginPercent: z.number().finite().min(0).max(1000).default(0),
  isActive: z.boolean(),
  reason: z.string().max(240).optional(),
});

function getOptionalUserBalanceIdr(req: Request): number | null {
  try {
    const cookies = parseCookieHeader(req.headers.cookie);
    const tokenFromCookie = cookies[SESSION_COOKIE_NAME];
    const authHeader = req.headers.authorization || '';
    const tokenFromHeader = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = tokenFromCookie || tokenFromHeader;
    if (!token) return null;
    const user = authService.getUserBySessionToken(token);
    if (!user) return null;
    const bal = dbStore.read().balances.find((b) => b.userId === user.id)?.availableBalance ?? 0;
    return Math.trunc(bal);
  } catch {
    return null;
  }
}

function getPublicBaseUrl(req: Request): string {
  const configured = (process.env.PUBLIC_APP_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured.startsWith('http')) return configured;
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0].trim() || req.protocol;
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0].trim() || req.headers.host;
  return `${proto}://${host}`;
}

// ---- Health & Status ----
app.get('/api/health', (_req: Request, res: Response) => {
  const snapshot = dbStore.read();
  const sync = modelSyncService.getState();
  const activeVpsProducts = snapshot.vpsProducts.filter((p) => p.isActive).length;
  const activeModels = modelCatalogService.getModels({ includeInactive: false }).length;
  const postgresConfigured = Boolean(
    (process.env.PGHOST || '').trim() &&
    (process.env.PGUSER || '').trim() &&
    (process.env.PGPASSWORD || '').trim()
  );

  res.json({
    status: 'ok',
    service: 'nexora-ai',
    phase: 'vps-deployment',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    checks: {
      app: { status: 'ok', nodeVersion: process.version },
      storage: {
        status: 'ok',
        driver: 'atomic-json-store',
        postgresConfigured,
      },
      gateway9Router: {
        configured: upstreamGatewayService.isConfigured(),
        syncStatus: sync.status,
        activeModelsCount: activeModels,
      },
      paykita: {
        configured: paykitaService.isConfigured(),
        webhookConfigured: paykitaService.isWebhookConfigured(),
      },
      email: {
        configured: emailService.isConfigured(),
      },
      backgroundJobs: {
        modelSyncIntervalMinutes: sync.intervalMinutes,
        lastSyncedAt: sync.lastSyncedAt,
      },
      vpsMarketplace: {
        status: 'ok',
        categoriesCount: snapshot.vpsCategories.length,
        activeProductsCount: activeVpsProducts,
      },
    },
  });
});

app.get('/api/config/status', (_req: Request, res: Response) => {
  const settings = dbStore.read().settings;
  res.json({
    phase: 4,
    gatewayConfigured: upstreamGatewayService.isConfigured(),
    paymentConfigured: paykitaService.isConfigured(),
    webhookConfigured: paykitaService.isWebhookConfigured(),
    emailConfigured: emailService.isConfigured(),
    postgresConfigured: Boolean(
      (process.env.PGHOST || '').trim() &&
      (process.env.PGUSER || '').trim() &&
      (process.env.PGPASSWORD || '').trim()
    ),
    authProvider: 'nexora-local-password',
    billingMode: 'prepaid-idr',
    adminProvisioned: authService.isAdminProvisioned(),
    minimumDepositIdr: settings.minimumDepositIdr,
    sync: modelSyncService.getState(),
  });
});

// ---- Standalone Authentication Routes (NO Google Login) ----
app.get('/api/auth/bootstrap-status', (_req: Request, res: Response) => {
  res.json({ adminProvisioned: authService.isAdminProvisioned() });
});

app.post('/api/auth/bootstrap-admin', loginLimiter, async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Invalid input.', details: parsed.error.flatten().fieldErrors } });
  }
  try {
    const user = await authService.bootstrapAdmin(parsed.data);
    const session = await authService.login({
      email: parsed.data.email,
      password: parsed.data.password,
      rememberMe: true,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setSessionCookie(res, session.sessionToken, session.expiresAt);
    return res.status(201).json({ user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'ADMIN_ALREADY_PROVISIONED') {
      return res.status(409).json({ error: { message: 'Administrator account is already configured.' } });
    }
    if (msg === 'EMAIL_EXISTS') {
      return res.status(409).json({ error: { message: 'Email is already registered.' } });
    }
    return res.status(500).json({ error: { message: 'Unable to bootstrap admin account.' } });
  }
});

app.post('/api/auth/register', loginLimiter, async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Please provide a valid name, email, and password (min 8 chars).' },
    });
  }

  try {
    const { user, verificationToken } = await authService.register(parsed.data);
    const emailResult = await emailService.sendTransactionalEmail({
      to: user.email,
      subject: 'Verify your NEXORA AI email',
      text: `Verification token: ${verificationToken}`,
    });

    const session = await authService.login({
      email: parsed.data.email,
      password: parsed.data.password,
      rememberMe: false,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setSessionCookie(res, session.sessionToken, session.expiresAt);

    return res.status(201).json({
      user: session.user,
      emailVerificationSent: emailResult.sent,
      emailServiceConfigured: emailResult.configured,
      emailNotice: emailResult.reason || null,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      return res.status(409).json({ error: { message: 'Email is already registered.' } });
    }
    return res.status(500).json({ error: { message: 'Registration failed.' } });
  }
});

app.post('/api/auth/login', loginLimiter, async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Please enter a valid email and password.' } });
  }

  try {
    const result = await authService.login({
      email: parsed.data.email,
      password: parsed.data.password,
      rememberMe: parsed.data.rememberMe,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setSessionCookie(res, result.sessionToken, result.expiresAt);
    return res.json({ user: result.user });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ACCOUNT_LOCKED') {
      return res.status(423).json({
        error: { message: 'Account temporarily locked due to too many failed attempts. Try again in 15 minutes.' },
      });
    }
    if (code === 'ACCOUNT_SUSPENDED') {
      return res.status(403).json({ error: { message: 'This account has been suspended.' } });
    }
    return res.status(401).json({ error: { message: 'Invalid email or password.' } });
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (req.sessionToken) {
    await authService.revokeSession(req.sessionToken);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.post('/api/auth/forgot-password', loginLimiter, async (req: Request, res: Response) => {
  const schema = z.object({ email: z.string().email().max(254) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Valid email is required.' } });
  }

  if (!emailService.isConfigured()) {
    return res.status(503).json({
      error: {
        message: 'Email service (SMTP) is not configured yet on the server. Password reset email cannot be sent.',
        code: 'email_unconfigured',
      },
    });
  }

  const { token } = await authService.createPasswordResetToken(parsed.data.email);
  if (token) {
    await emailService.sendTransactionalEmail({
      to: parsed.data.email,
      subject: 'NEXORA AI Password Reset',
      text: `Use this reset token: ${token}`,
    });
  }
  return res.json({
    ok: true,
    message: 'If the account exists, a password reset link will be sent.',
  });
});

app.post('/api/auth/reset-password', loginLimiter, async (req: Request, res: Response) => {
  const schema = z.object({
    token: z.string().min(10).max(200),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Valid reset token and password (min 8 chars) required.' } });
  }
  try {
    await authService.resetPassword(parsed.data.token, parsed.data.newPassword);
    return res.json({ ok: true, message: 'Password reset successfully. Please sign in again.' });
  } catch {
    return res.status(400).json({ error: { message: 'Invalid or expired reset token.' } });
  }
});

app.post('/api/auth/verify-email', async (req: Request, res: Response) => {
  const schema = z.object({ token: z.string().min(10).max(200) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Valid verification token required.' } });
  }
  try {
    await authService.verifyEmailToken(parsed.data.token);
    return res.json({ ok: true, message: 'Email verified successfully.' });
  } catch {
    return res.status(400).json({ error: { message: 'Invalid or expired verification token.' } });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'New password must be at least 8 characters.' } });
  }
  try {
    await authService.changePassword(req.user!.id, parsed.data.currentPassword, parsed.data.newPassword);
    return res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_CURRENT_PASSWORD') {
      return res.status(400).json({ error: { message: 'Current password is incorrect.' } });
    }
    return res.status(500).json({ error: { message: 'Unable to update password.' } });
  }
});

// ---- Customer API Key Management ----
app.get('/api/dashboard/keys', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ keys: apiKeyService.listUserKeys(req.user!.id) });
});

app.post('/api/dashboard/keys', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createKeySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Key name is required (1–80 characters).' } });
  }
  const { apiKey, secret } = await apiKeyService.createKey({
    userId: req.user!.id,
    name: parsed.data.name,
    usageLimitIdr: parsed.data.usageLimitIdr ?? null,
  });
  res.status(201).json({ apiKey, secret });
});

app.delete('/api/dashboard/keys/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const apiKey = await apiKeyService.revokeKey({
      keyId: req.params.id,
      userId: req.user!.id,
      isAdmin: req.user!.role === 'admin',
    });
    res.json({ apiKey });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'KEY_NOT_FOUND') return res.status(404).json({ error: { message: 'API key not found.' } });
    if (code === 'FORBIDDEN') return res.status(403).json({ error: { message: 'Forbidden.' } });
    return res.status(500).json({ error: { message: 'Failed to revoke key.' } });
  }
});

app.post('/api/dashboard/keys/:id/rotate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { apiKey, secret } = await apiKeyService.rotateKey({
      keyId: req.params.id,
      userId: req.user!.id,
    });
    res.json({ apiKey, secret });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'KEY_NOT_FOUND') return res.status(404).json({ error: { message: 'API key not found.' } });
    if (code === 'FORBIDDEN') return res.status(403).json({ error: { message: 'Forbidden.' } });
    return res.status(500).json({ error: { message: 'Failed to rotate key.' } });
  }
});

// ---- Customer Dashboard Data ----
app.get('/api/dashboard/overview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const snapshot = dbStore.read();
  const userId = req.user!.id;
  const balance = snapshot.balances.find((b) => b.userId === userId)?.availableBalance ?? 0;
  const keys = snapshot.apiKeys.filter((k) => k.userId === userId);
  const usageLogs = snapshot.usageLogs.filter((u) => u.userId === userId);
  const transactions = snapshot.transactions.filter((t) => t.userId === userId);

  const totalInputTokens = usageLogs.reduce((s, u) => s + u.inputTokens, 0);
  const totalOutputTokens = usageLogs.reduce((s, u) => s + u.outputTokens, 0);
  const totalSpendingIdr = usageLogs.reduce((s, u) => s + u.costIdr, 0);

  res.json({
    balanceIdr: Math.trunc(balance),
    totalRequests: usageLogs.length,
    totalInputTokens,
    totalOutputTokens,
    totalSpendingIdr,
    activeKeys: keys.filter((k) => k.status === 'active').length,
    recentTransactions: transactions.slice(0, 10),
    recentRequests: usageLogs.slice(0, 10),
  });
});

app.get('/api/dashboard/transactions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const transactions = dbStore
    .read()
    .transactions.filter((t) => t.userId === req.user!.id);
  res.json({ transactions });
});

app.get('/api/dashboard/usage', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const usageLogs = dbStore
    .read()
    .usageLogs.filter((u) => u.userId === req.user!.id);
  res.json({ usageLogs });
});

// ---- PayKita Deposits & Reconciliation ----
app.get('/api/dashboard/deposits', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const snapshot = dbStore.read();
  const deposits = snapshot.deposits.filter((d) => d.userId === req.user!.id);
  res.json({
    deposits,
    paymentConfigured: paykitaService.isConfigured(),
    minimumDepositIdr: snapshot.settings.minimumDepositIdr,
  });
});

app.get('/api/dashboard/deposits/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const deposit = dbStore.read().deposits.find(
    (d) => d.id === req.params.id && (d.userId === req.user!.id || req.user!.role === 'admin')
  );
  if (!deposit) {
    return res.status(404).json({ error: { message: 'Deposit invoice not found.' } });
  }

  // Optional backup reconciliation via PayKita GET /api/orders/:id
  if (req.query.reconcile === '1' && deposit.status === 'pending' && deposit.paykitaOrderId) {
    const check = await paykitaService.getOrderStatus(deposit.paykitaOrderId);
    if (check.ok && check.order) {
      if (check.order.status === 'paid') {
        await paykitaService.settlePaidOrder({
          providerEventId: `reconcile:${check.order.id}`,
          orderId: check.order.id,
          reference: deposit.reference,
          eventType: 'order.paid',
          paidAmount: check.order.pay_amount,
          paidAt: check.order.paid_at,
          signatureVerified: true,
        });
      } else if (check.order.status === 'expired' || check.order.status === 'cancelled') {
        await dbStore.runTransaction((draft) => {
          const target = draft.deposits.find((d) => d.id === deposit.id);
          if (target && target.status === 'pending') {
            target.status = check.order!.status === 'expired' ? 'expired' : 'cancelled';
            target.updatedAt = new Date().toISOString();
          }
        });
      }
      const updated = dbStore.read().deposits.find((d) => d.id === deposit.id);
      return res.json({ deposit: updated, reconciled: true });
    }
  }

  return res.json({ deposit });
});

app.post('/api/dashboard/deposits', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createDepositSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Invalid deposit amount.' } });
  }

  const settings = dbStore.read().settings;
  if (parsed.data.amount < settings.minimumDepositIdr) {
    return res.status(400).json({
      error: { message: `Minimum deposit is Rp${settings.minimumDepositIdr.toLocaleString('id-ID')}.` },
    });
  }

  if (!paykitaService.isConfigured()) {
    return res.status(503).json({
      error: {
        message: 'PayKita API key (PAYKITA_API_KEY) belum dikonfigurasi pada server. Deposit QRIS belum aktif.',
        code: 'payment_unconfigured',
      },
    });
  }

  const now = new Date().toISOString();
  const invoiceNumber = `INV-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const reference = invoiceNumber;
  const baseUrl = getPublicBaseUrl(req);

  const orderResult = await paykitaService.createOrder({
    baseAmount: parsed.data.amount,
    reference,
    redirectUrl: `${baseUrl}/dashboard/billing`,
    webhookUrl: `${baseUrl}/webhook/paykita`,
    ttlSeconds: settings.defaultTtlSeconds,
  });

  if (!orderResult.ok || !orderResult.order) {
    return res.status(502).json({
      error: { message: orderResult.error || 'Failed to create PayKita order.' },
    });
  }

  const deposit = await dbStore.runTransaction((draft) => {
    const record = {
      id: crypto.randomUUID(),
      userId: req.user!.id,
      invoiceNumber,
      paykitaOrderId: orderResult.order!.id,
      reference,
      baseAmount: Math.trunc(parsed.data.amount),
      payAmount: Math.trunc(orderResult.order!.pay_amount),
      status: 'pending' as const,
      qrisString: orderResult.order!.qris_string || orderResult.order!.qr_code || null,
      checkoutUrl: orderResult.order!.checkout_url || null,
      expiresAt: orderResult.order!.expires_at || null,
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    };
    draft.deposits.unshift(record);
    return record;
  });

  return res.status(201).json({ deposit });
});

// ---- Public Pricing & Token Calculator ----
app.get('/api/pricing', (_req: Request, res: Response) => {
  const globalPricing = pricingService.getGlobalPricing();
  const activeOverrides = pricingService.getOverrides().filter((o) => o.isActive);
  res.json({
    globalPricing,
    modelPricingOverrides: activeOverrides,
  });
});

app.post('/api/calculator/estimate', async (req: Request, res: Response) => {
  const parsed = calculatorEstimateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Invalid calculator input.', details: parsed.error.flatten().fieldErrors },
    });
  }

  if (upstreamGatewayService.isConfigured() && modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }

  const model = modelCatalogService.getModelById(parsed.data.modelId);
  if (!model || model.status !== 'active') {
    return res.status(404).json({
      error: { message: 'Model not found or unavailable in the 9Router catalog.', code: 'model_not_found' },
    });
  }

  const currentBalanceIdr = getOptionalUserBalanceIdr(req);
  const estimate = pricingService.calculateEstimate({
    model,
    budgetIdr: parsed.data.budgetIdr,
    mode: parsed.data.mode,
    inputSharePercent: parsed.data.inputSharePercent,
    currentBalanceIdr,
  });

  return res.json({
    estimate,
    currentBalanceIdr,
    simulationOnly: true,
  });
});

app.post('/api/calculator/compare', async (req: Request, res: Response) => {
  const parsed = calculatorCompareSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Invalid compare request.', details: parsed.error.flatten().fieldErrors },
    });
  }

  if (upstreamGatewayService.isConfigured() && modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }

  const currentBalanceIdr = getOptionalUserBalanceIdr(req);
  const uniqueIds = Array.from(new Set(parsed.data.modelIds));
  const comparisons = [];
  const missingModelIds: string[] = [];

  for (const modelId of uniqueIds) {
    const model = modelCatalogService.getModelById(modelId);
    if (!model || model.status !== 'active') {
      missingModelIds.push(modelId);
      continue;
    }
    comparisons.push(
      pricingService.calculateEstimate({
        model,
        budgetIdr: parsed.data.budgetIdr,
        mode: parsed.data.mode,
        inputSharePercent: parsed.data.inputSharePercent,
        currentBalanceIdr,
      })
    );
  }

  let bestValueModelId: string | null = null;
  let maxTokens = -1;
  for (const item of comparisons) {
    if (item.estimatedTotalTokens > maxTokens) {
      maxTokens = item.estimatedTotalTokens;
      bestValueModelId = item.modelId;
    }
  }

  return res.json({
    comparisons,
    bestValueModelId,
    missingModelIds,
    currentBalanceIdr,
    simulationOnly: true,
  });
});

// ---- Public Model Catalog & Providers ----
app.get('/api/models', async (req: Request, res: Response) => {
  const configured = upstreamGatewayService.isConfigured();
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const provider = typeof req.query.provider === 'string' ? req.query.provider : undefined;

  if (configured && modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }

  const sync = modelSyncService.getState();
  const catalog = modelCatalogService.getModels({ search, provider, includeInactive: false });
  const summary = modelCatalogService.getSummary();

  res.json({
    configured,
    reachable: sync.status === 'success' || (configured && summary.totalModels > 0),
    models: catalog.map((m) => {
      const resolved = pricingService.resolveModelPricing(m.id);
      return {
        id: m.id,
        displayName: m.displayName,
        object: 'model',
        owned_by: m.provider,
        provider: m.provider,
        status: m.status,
        availableUpstream: m.availableUpstream,
        context_length: m.contextWindow ?? undefined,
        max_completion_tokens: m.maxOutput ?? undefined,
        customerInputPricePer1M: resolved.inputPricePer1M,
        customerOutputPricePer1M: resolved.outputPricePer1M,
        profitMarginPercent: resolved.marginPercent,
        pricingSource: resolved.source,
        capabilities: m.capabilities,
        lastSyncedAt: m.lastSyncedAt,
      };
    }),
    providers: summary.providers,
    sync: {
      status: sync.status,
      lastSyncedAt: sync.lastSyncedAt,
      lastCheckedAt: sync.lastCheckedAt,
      lastErrorCode: sync.lastErrorCode,
      lastErrorMessage: sync.lastErrorMessage,
      intervalMinutes: sync.intervalMinutes,
    },
    error: sync.status === 'error' ? sync.lastErrorMessage ?? undefined : undefined,
  });
});

app.get('/api/models/*', (req: Request, res: Response) => {
  const rawId = decodeURIComponent(req.params[0] || '');
  const model = modelCatalogService.getModelById(rawId);
  if (!model || model.status !== 'active') {
    return res.status(404).json({ error: { message: 'Model not found or unavailable.', code: 'model_not_found' } });
  }
  const resolved = pricingService.resolveModelPricing(model.id);
  return res.json({
    id: model.id,
    displayName: model.displayName,
    provider: model.provider,
    status: model.status,
    context_length: model.contextWindow,
    max_completion_tokens: model.maxOutput,
    customerInputPricePer1M: resolved.inputPricePer1M,
    customerOutputPricePer1M: resolved.outputPricePer1M,
    profitMarginPercent: resolved.marginPercent,
    pricingSource: resolved.source,
    capabilities: model.capabilities,
    lastSyncedAt: model.lastSyncedAt,
  });
});

app.get('/api/providers', async (_req: Request, res: Response) => {
  const configured = upstreamGatewayService.isConfigured();
  if (configured && modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }
  const sync = modelSyncService.getState();
  res.json({
    configured,
    syncStatus: sync.status,
    lastCheckedAt: sync.lastCheckedAt,
    providers: providerService.getProviders({ status: sync.status, lastCheckedAt: sync.lastCheckedAt }),
  });
});

// ---- OpenAI-compatible Customer Gateway Proxy ----
app.get('/v1/models', async (_req: Request, res: Response) => {
  if (!upstreamGatewayService.isConfigured()) {
    return res.status(503).json({
      error: { message: 'Upstream gateway is not configured.', type: 'service_unavailable' },
    });
  }
  if (modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }
  const active = modelCatalogService.getModels({ includeInactive: false });
  return res.json({
    object: 'list',
    data: active.map((m) => ({
      id: m.id,
      object: 'model',
      owned_by: m.provider,
      context_length: m.contextWindow ?? undefined,
      max_completion_tokens: m.maxOutput ?? undefined,
      capabilities: m.capabilities,
    })),
  });
});

app.post('/v1/chat/completions', requireCustomerApiKey, async (req: AuthenticatedRequest, res: Response) => {
  const apiKey = req.apiKey!;
  const snapshot = dbStore.read();
  const user = snapshot.users.find((u) => u.id === apiKey.userId);

  if (!user || user.status !== 'active') {
    return res.status(403).json({
      error: { message: 'Account is suspended or inactive.', type: 'authentication_error' },
    });
  }

  const balance = snapshot.balances.find((b) => b.userId === user.id)?.availableBalance ?? 0;
  const minBalance = snapshot.settings.minimumRequestBalanceIdr;
  if (balance < minBalance) {
    return res.status(402).json({
      error: {
        message: 'Insufficient prepaid balance. Please deposit IDR before calling the API.',
        type: 'insufficient_balance',
      },
    });
  }

  const requestedModelId = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
  if (!requestedModelId) {
    return res.status(400).json({
      error: { message: 'Field "model" is required.', type: 'invalid_request_error' },
    });
  }

  if (modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }

  const catalogModel = modelCatalogService.getModelById(requestedModelId);
  if (!catalogModel || catalogModel.status !== 'active') {
    return res.status(404).json({
      error: {
        message: `Model "${requestedModelId}" is not available in the 9Router catalog.`,
        type: 'invalid_request_error',
        code: 'model_not_found',
      },
    });
  }

  const forward = await upstreamGatewayService.forwardChatCompletion(req.body as Record<string, unknown>);
  const usage = (forward.body as { usage?: { prompt_tokens?: number; completion_tokens?: number } })?.usage;
  const hasActualUsage =
    usage !== undefined &&
    usage !== null &&
    (typeof usage.prompt_tokens === 'number' || typeof usage.completion_tokens === 'number');
  const inputTokens = hasActualUsage ? Math.max(0, Math.trunc(usage?.prompt_tokens ?? 0)) : 0;
  const outputTokens = hasActualUsage ? Math.max(0, Math.trunc(usage?.completion_tokens ?? 0)) : 0;

  const billing = pricingService.computeActualCostIdr({
    modelId: requestedModelId,
    inputTokens,
    outputTokens,
  });
  const costIdr = forward.ok && hasActualUsage ? billing.costIdr : 0;

  if (forward.ok) {
    const requestId = `req-${crypto.randomUUID()}`;
    await dbStore.runTransaction((draft) => {
      if (costIdr > 0) {
        const userBal = draft.balances.find((b) => b.userId === user.id)?.availableBalance ?? 0;
        if (userBal >= costIdr) {
          dbStore.creditBalanceAtomic(draft, {
            userId: user.id,
            amount: -costIdr,
            type: 'usage_deduction',
            reference: `usage:${requestId}`,
            description: `API usage ${requestedModelId} (${inputTokens} in / ${outputTokens} out)`,
          });
        }
      }
      draft.usageLogs.unshift({
        id: crypto.randomUUID(),
        requestId,
        userId: user.id,
        apiKeyId: apiKey.id,
        modelId: requestedModelId,
        inputTokens,
        outputTokens,
        costIdr,
        statusCode: forward.status,
        snapshotInputPricePer1M: billing.pricing.inputPricePer1M,
        snapshotOutputPricePer1M: billing.pricing.outputPricePer1M,
        snapshotPricingSource: billing.pricing.source,
        createdAt: new Date().toISOString(),
      });
    });
    await apiKeyService.touchKeyUsage({ keyId: apiKey.id, inputTokens, outputTokens, costIdr });
  }

  return res.status(forward.status).json(forward.body);
});

// ---- Admin Endpoints ----
app.get('/api/admin/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const s = dbStore.read();
  const totalBalance = s.balances.reduce((sum, b) => sum + b.availableBalance, 0);
  const totalPaidDeposits = s.deposits
    .filter((d) => d.status === 'paid')
    .reduce((sum, d) => sum + d.baseAmount, 0);

  res.json({
    totalUsers: s.users.length,
    totalBalanceIdr: totalBalance,
    totalPaidDepositsIdr: totalPaidDeposits,
    totalDeposits: s.deposits.length,
    totalApiKeys: s.apiKeys.length,
    totalRequests: s.usageLogs.length,
    webhookEventsCount: s.paymentEvents.length,
    settings: s.settings,
  });
});

app.get('/api/admin/users', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const s = dbStore.read();
  const users = s.users.map((u) => ({
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerified,
    balanceIdr: s.balances.find((b) => b.userId === u.id)?.availableBalance ?? 0,
    createdAt: u.createdAt,
  }));
  res.json({ users });
});

app.patch('/api/admin/users/:id/status', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({ status: z.enum(['active', 'suspended']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Invalid status.' } });

  try {
    const updated = await dbStore.runTransaction((draft) => {
      const target = draft.users.find((u) => u.id === req.params.id);
      if (!target) throw new Error('NOT_FOUND');
      target.status = parsed.data.status;
      target.updatedAt = new Date().toISOString();
      draft.adminLogs.unshift({
        id: crypto.randomUUID(),
        adminId: req.user!.id,
        action: `user_${parsed.data.status}`,
        targetType: 'user',
        targetId: target.id,
        reason: `Account status changed to ${parsed.data.status}`,
        metadata: {},
        createdAt: new Date().toISOString(),
      });
      return { id: target.id, status: target.status };
    });
    res.json({ user: updated });
  } catch {
    res.status(404).json({ error: { message: 'User not found.' } });
  }
});

app.post('/api/admin/users/:id/adjust-balance', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = adjustBalanceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Provide non-zero integer amount and reason (min 3 chars).' } });
  }

  try {
    const tx = await dbStore.runTransaction((draft) => {
      const target = draft.users.find((u) => u.id === req.params.id);
      if (!target) throw new Error('NOT_FOUND');

      const record = dbStore.creditBalanceAtomic(draft, {
        userId: target.id,
        amount: parsed.data.amount,
        type: 'admin_adjustment',
        reference: `adj:${crypto.randomUUID()}`,
        description: `Admin adjustment: ${parsed.data.reason}`,
      });

      draft.adminLogs.unshift({
        id: crypto.randomUUID(),
        adminId: req.user!.id,
        action: 'adjust_balance',
        targetType: 'user',
        targetId: target.id,
        reason: parsed.data.reason,
        metadata: {
          amount: record.amount,
          balanceBefore: record.balanceBefore,
          balanceAfter: record.balanceAfter,
        },
        createdAt: new Date().toISOString(),
      });

      return record;
    });
    return res.json({ transaction: tx });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') return res.status(404).json({ error: { message: 'User not found.' } });
    if (msg === 'INSUFFICIENT_BALANCE') {
      return res.status(400).json({ error: { message: 'Adjustment would result in negative balance.' } });
    }
    return res.status(500).json({ error: { message: 'Failed to adjust balance.' } });
  }
});

app.get('/api/admin/deposits', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ deposits: dbStore.read().deposits });
});

app.get('/api/admin/webhooks', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ events: dbStore.read().paymentEvents });
});

app.get('/api/admin/keys', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ keys: apiKeyService.listAllKeys() });
});

app.get('/api/admin/logs', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ logs: dbStore.read().adminLogs });
});

app.patch('/api/admin/settings', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Invalid settings.' } });

  const settings = await dbStore.runTransaction((draft) => {
    if (parsed.data.minimumDepositIdr !== undefined) {
      draft.settings.minimumDepositIdr = parsed.data.minimumDepositIdr;
    }
    if (parsed.data.minimumRequestBalanceIdr !== undefined) {
      draft.settings.minimumRequestBalanceIdr = parsed.data.minimumRequestBalanceIdr;
    }
    if (parsed.data.defaultTtlSeconds !== undefined) {
      draft.settings.defaultTtlSeconds = parsed.data.defaultTtlSeconds;
    }
    draft.settings.updatedAt = new Date().toISOString();
    draft.adminLogs.unshift({
      id: crypto.randomUUID(),
      adminId: req.user!.id,
      action: 'update_settings',
      targetType: 'settings',
      targetId: 'global',
      reason: 'Updated marketplace settings',
      metadata: parsed.data,
      createdAt: new Date().toISOString(),
    });
    return draft.settings;
  });
  res.json({ settings });
});

// Phase 2 Admin Model & Sync routes
app.get('/api/admin/gateway/check', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  res.json(await upstreamGatewayService.checkConnection());
});

app.get('/api/admin/sync/status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ sync: modelSyncService.getState(), summary: modelCatalogService.getSummary() });
});

app.post('/api/admin/sync', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  const result = await modelSyncService.syncModels('manual');
  const summary = modelCatalogService.getSummary();
  res.status(result.ok || result.state.status === 'stale' ? 200 : 502).json({
    ok: result.ok,
    skipped: Boolean(result.skipped),
    sync: result.state,
    summary,
    models: modelCatalogService.getModels({ includeInactive: true }),
    providers: providerService.getProviders({ status: result.state.status, lastCheckedAt: result.state.lastCheckedAt }),
  });
});

app.get('/api/admin/models', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  if (upstreamGatewayService.isConfigured() && modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const provider = typeof req.query.provider === 'string' ? req.query.provider : undefined;
  res.json({
    models: modelCatalogService.getModels({ search, provider, includeInactive: true }),
    summary: modelCatalogService.getSummary(),
    sync: modelSyncService.getState(),
    providers: providerService.getProviders({
      status: modelSyncService.getState().status,
      lastCheckedAt: modelSyncService.getState().lastCheckedAt,
    }),
  });
});

app.patch('/api/admin/models/*', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const rawId = decodeURIComponent(req.params[0] || '');
  const parsed = updateModelSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Invalid model update payload.' } });
  }
  const updated = modelCatalogService.updateModelAdminFields(rawId, parsed.data);
  if (!updated) return res.status(404).json({ error: { message: 'Model not found.' } });
  return res.json({ model: updated, summary: modelCatalogService.getSummary() });
});

// Phase 4 Admin Pricing Management routes
app.get('/api/admin/pricing', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  if (upstreamGatewayService.isConfigured() && modelSyncService.getState().status === 'idle') {
    await modelSyncService.syncModels('scheduled');
  }
  const globalPricing = pricingService.getGlobalPricing();
  const overrides = pricingService.getOverrides();
  const activeOverrideIds = new Set(overrides.filter((o) => o.isActive).map((o) => o.modelId));
  const allModels = modelCatalogService.getModels({ includeInactive: true });
  const modelsWithoutOverride = allModels
    .filter((m) => !activeOverrideIds.has(m.id))
    .map((m) => ({
      id: m.id,
      displayName: m.displayName,
      provider: m.provider,
      status: m.status,
    }));

  return res.json({
    globalPricing,
    overrides,
    models: allModels.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      provider: m.provider,
      status: m.status,
      resolved: pricingService.resolveModelPricing(m.id),
    })),
    modelsWithoutOverride,
    history: pricingService.getHistory(100),
  });
});

app.patch('/api/admin/pricing/global', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = globalPricingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Invalid global pricing payload.', details: parsed.error.flatten().fieldErrors },
    });
  }

  const updated = await pricingService.updateGlobalPricing({
    baseInputPricePer1M: parsed.data.baseInputPricePer1M,
    baseOutputPricePer1M: parsed.data.baseOutputPricePer1M,
    defaultMarginPercent: parsed.data.defaultMarginPercent,
    adminId: req.user!.id,
    reason: parsed.data.reason,
  });

  await dbStore.runTransaction((draft) => {
    draft.adminLogs.unshift({
      id: crypto.randomUUID(),
      adminId: req.user!.id,
      action: 'update_global_pricing',
      targetType: 'pricing',
      targetId: 'global',
      reason: parsed.data.reason || 'Updated global pricing',
      metadata: {
        baseInputPricePer1M: updated.baseInputPricePer1M,
        baseOutputPricePer1M: updated.baseOutputPricePer1M,
        defaultMarginPercent: updated.defaultMarginPercent,
      },
      createdAt: new Date().toISOString(),
    });
  });

  return res.json({
    globalPricing: updated,
    history: pricingService.getHistory(100),
  });
});

app.put('/api/admin/pricing/models/*', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const rawId = decodeURIComponent(req.params[0] || '');
  if (!rawId) {
    return res.status(400).json({ error: { message: 'Model ID is required.' } });
  }
  const parsed = modelOverrideSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Invalid model override payload.', details: parsed.error.flatten().fieldErrors },
    });
  }

  const record = await pricingService.upsertModelOverride({
    modelId: rawId,
    inputPricePer1M: parsed.data.inputPricePer1M,
    outputPricePer1M: parsed.data.outputPricePer1M,
    marginPercent: parsed.data.marginPercent,
    isActive: parsed.data.isActive,
    adminId: req.user!.id,
    reason: parsed.data.reason,
  });

  await dbStore.runTransaction((draft) => {
    draft.adminLogs.unshift({
      id: crypto.randomUUID(),
      adminId: req.user!.id,
      action: 'upsert_model_pricing',
      targetType: 'model_pricing',
      targetId: rawId,
      reason: parsed.data.reason || 'Updated model pricing override',
      metadata: {
        inputPricePer1M: record.inputPricePer1M,
        outputPricePer1M: record.outputPricePer1M,
        marginPercent: record.marginPercent,
        isActive: record.isActive,
      },
      createdAt: new Date().toISOString(),
    });
  });

  return res.json({
    override: record,
    resolved: pricingService.resolveModelPricing(rawId),
    history: pricingService.getHistory(100),
  });
});

// ---- PHASE VPS: Public Catalog, Customer Orders/Services, Renewals & Manual Admin Activation ----
const createVpsOrderSchema = z.object({
  productId: z.string().min(1).max(120),
  serviceName: z.string().min(2).max(100),
  requestedOs: z.string().min(2).max(100),
  requestedUsername: z.string().min(2).max(40).regex(/^[a-zA-Z0-9_-]+$/),
  requestedAuthMethod: z.enum(['password', 'ssh_key']).default('password'),
  requestedSshPublicKey: z.string().max(4000).optional().nullable(),
  customerNote: z.string().max(500).optional().nullable(),
  durationMonths: z.number().int().min(1).max(12).default(1),
});

const activateVpsOrderSchema = z.object({
  providerName: z.string().min(2).max(120),
  providerVpsId: z.string().min(1).max(120),
  ipAddress: z.string().min(4).max(64),
  sshPort: z.number().int().min(1).max(65535).default(22),
  username: z.string().min(1).max(64),
  rootPassword: z.string().min(1).max(256),
  operatingSystem: z.string().min(2).max(120),
  activatedAt: z.string().optional(),
  expiresAt: z.string().min(8),
  customerNote: z.string().max(1000).optional(),
  accessNote: z.string().max(1000).optional(),
});

const updateVpsOrderStatusSchema = z.object({
  status: z.enum(['UNPAID', 'PAID_PENDING_ACTIVATION', 'PROCESSING', 'ACTIVE', 'REJECTED', 'EXPIRED', 'SUSPENDED']),
  adminInternalNote: z.string().max(1000).optional(),
  rejectionReason: z.string().max(500).optional(),
});

const vpsProductSchema = z.object({
  categorySlug: z.enum(['nat', 'dedicated-ip', 'windows-rdp']),
  name: z.string().min(2).max(120),
  cpuVcpu: z.number().int().min(1).max(256),
  ramGb: z.number().positive().max(2048),
  storageGb: z.number().int().min(1).max(100000),
  ipType: z.string().min(2).max(40),
  bandwidthInfo: z.string().max(120).default('Sesuai kebijakan provider'),
  osOptions: z.array(z.string().min(1).max(100)).min(1),
  windowsVersion: z.string().max(120).nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  providerName: z.string().max(120).nullable().optional(),
  baseCostIdr: z.number().int().min(0).max(100_000_000),
  ipAddonCostIdr: z.number().int().min(0).max(100_000_000).default(0),
  markupIdr: z.number().int().min(0).max(100_000_000).default(7000),
  durationDays: z.number().int().min(1).max(365).default(30),
  stockCount: z.number().int().min(0).max(100000).nullable().optional(),
  badge: z.enum(['POPULER', 'HEMAT']).nullable().optional(),
  isActive: z.boolean().default(false),
});

app.get('/api/vps/catalog', (req: Request, res: Response) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const location = typeof req.query.location === 'string' ? req.query.location : undefined;
  const maxPrice = req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : undefined;
  const minRam = req.query.minRam !== undefined ? Number(req.query.minRam) : undefined;
  const minCpu = req.query.minCpu !== undefined ? Number(req.query.minCpu) : undefined;

  return res.json({
    ...vpsService.getCatalog({
      category,
      search,
      location,
      maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
      minRam: Number.isFinite(minRam) ? minRam : undefined,
      minCpu: Number.isFinite(minCpu) ? minCpu : undefined,
    }),
    paymentConfigured: paykitaService.isConfigured(),
  });
});

app.get('/api/vps/my', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.json(vpsService.getCustomerDashboard(req.user!.id));
});

app.post('/api/vps/orders', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createVpsOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Input pemesanan VPS tidak valid.', details: parsed.error.flatten().fieldErrors },
    });
  }

  try {
    const order = await vpsService.createOrder({
      userId: req.user!.id,
      ...parsed.data,
    });

    if (!paykitaService.isConfigured()) {
      return res.status(201).json({
        order,
        paymentConfigured: false,
        paymentNotice:
          'Pesanan internal berhasil dibuat dengan status UNPAID. PayKita API key (PAYKITA_API_KEY) belum dikonfigurasi pada server sehingga invoice QRIS otomatis belum tersedia.',
      });
    }

    const baseUrl = getPublicBaseUrl(req);
    const settings = dbStore.read().settings;
    const payRes = await paykitaService.createOrder({
      baseAmount: order.snapshotTotalPriceIdr,
      reference: order.paykitaReference || order.orderNumber,
      redirectUrl: `${baseUrl}/dashboard/my-vps`,
      webhookUrl: `${baseUrl}/webhook/paykita`,
      ttlSeconds: settings.defaultTtlSeconds,
    });

    if (!payRes.ok || !payRes.order) {
      return res.status(201).json({
        order,
        paymentConfigured: true,
        paymentError: payRes.error || 'Gagal membuat invoice PayKita.',
      });
    }

    const updatedOrder = await vpsService.attachPaykitaInvoiceToOrder({
      orderId: order.id,
      paykitaOrderId: payRes.order.id,
      payAmount: payRes.order.pay_amount,
      qrisString: payRes.order.qris_string || payRes.order.qr_code || null,
      checkoutUrl: payRes.order.checkout_url || null,
      expiresAt: payRes.order.expires_at || null,
    });

    return res.status(201).json({
      order: updatedOrder,
      paymentConfigured: true,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'PRODUCT_NOT_AVAILABLE') {
      return res.status(404).json({ error: { message: 'Produk VPS tidak ditemukan atau belum tersedia.' } });
    }
    if (code === 'OUT_OF_STOCK') {
      return res.status(409).json({ error: { message: 'Stok paket VPS sedang habis.' } });
    }
    if (code === 'INVALID_OS') {
      return res.status(400).json({ error: { message: 'Pilihan sistem operasi tidak didukung paket ini.' } });
    }
    return res.status(500).json({ error: { message: 'Gagal membuat pesanan VPS.' } });
  }
});

app.get('/api/vps/services/:id/credentials', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const credentials = vpsService.getServiceCredentials({
      serviceId: req.params.id,
      requesterId: req.user!.id,
      isAdmin: req.user!.role === 'admin',
    });
    return res.json({ credentials });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'SERVICE_NOT_FOUND') return res.status(404).json({ error: { message: 'Layanan VPS tidak ditemukan.' } });
    if (code === 'FORBIDDEN') return res.status(403).json({ error: { message: 'Akses ditolak.' } });
    return res.status(404).json({ error: { message: 'Kredensial belum tersedia.' } });
  }
});

app.post('/api/vps/services/:id/renew', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({ durationMonths: z.number().int().min(1).max(12).default(1) });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Durasi perpanjangan tidak valid.' } });
  }

  try {
    const renewal = await vpsService.createRenewal({
      userId: req.user!.id,
      serviceId: req.params.id,
      durationMonths: parsed.data.durationMonths,
    });

    if (!paykitaService.isConfigured()) {
      return res.status(201).json({
        renewal,
        paymentConfigured: false,
        paymentNotice: 'Invoice perpanjangan dibuat (UNPAID). PayKita belum dikonfigurasi pada server.',
      });
    }

    const baseUrl = getPublicBaseUrl(req);
    const settings = dbStore.read().settings;
    const payRes = await paykitaService.createOrder({
      baseAmount: renewal.snapshotPriceIdr,
      reference: renewal.paykitaReference || renewal.invoiceNumber,
      redirectUrl: `${baseUrl}/dashboard/my-vps`,
      webhookUrl: `${baseUrl}/webhook/paykita`,
      ttlSeconds: settings.defaultTtlSeconds,
    });

    if (!payRes.ok || !payRes.order) {
      return res.status(201).json({ renewal, paymentConfigured: true, paymentError: payRes.error });
    }

    const updated = await vpsService.attachPaykitaInvoiceToRenewal({
      renewalId: renewal.id,
      paykitaOrderId: payRes.order.id,
      payAmount: payRes.order.pay_amount,
      qrisString: payRes.order.qris_string || payRes.order.qr_code || null,
      checkoutUrl: payRes.order.checkout_url || null,
      expiresAt: payRes.order.expires_at || null,
    });

    return res.status(201).json({ renewal: updated, paymentConfigured: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'SERVICE_NOT_FOUND') {
      return res.status(404).json({ error: { message: 'Layanan VPS tidak ditemukan.' } });
    }
    return res.status(500).json({ error: { message: 'Gagal membuat invoice perpanjangan.' } });
  }
});

// Admin VPS Routes
app.get('/api/admin/vps/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.json(vpsService.getAdminOverview());
});

app.post('/api/admin/vps/products', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = vpsProductSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Data produk VPS tidak valid.', details: parsed.error.flatten().fieldErrors },
    });
  }
  try {
    const product = await vpsService.createOrUpdateProduct({
      adminId: req.user!.id,
      ...parsed.data,
      windowsVersion: parsed.data.windowsVersion ?? null,
      location: parsed.data.location ?? null,
      providerName: parsed.data.providerName ?? null,
      stockCount: parsed.data.stockCount ?? null,
      badge: parsed.data.badge ?? null,
    });
    return res.status(201).json({ product });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'WINDOWS_RDP_INCOMPLETE') {
      return res.status(400).json({
        error: {
          message:
            'Produk Windows RDP hanya dapat diaktifkan jika Versi Windows, Lokasi, Provider, dan Harga Modal sudah diisi lengkap.',
        },
      });
    }
    return res.status(400).json({ error: { message: code || 'Gagal membuat produk VPS.' } });
  }
});

app.put('/api/admin/vps/products/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = vpsProductSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Data produk VPS tidak valid.', details: parsed.error.flatten().fieldErrors },
    });
  }
  try {
    const product = await vpsService.createOrUpdateProduct({
      id: req.params.id,
      adminId: req.user!.id,
      ...parsed.data,
      windowsVersion: parsed.data.windowsVersion ?? null,
      location: parsed.data.location ?? null,
      providerName: parsed.data.providerName ?? null,
      stockCount: parsed.data.stockCount ?? null,
      badge: parsed.data.badge ?? null,
    });
    return res.json({ product });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'PRODUCT_NOT_FOUND') return res.status(404).json({ error: { message: 'Produk tidak ditemukan.' } });
    if (code === 'WINDOWS_RDP_INCOMPLETE') {
      return res.status(400).json({
        error: {
          message:
            'Produk Windows RDP hanya dapat diaktifkan jika Versi Windows, Lokasi, Provider, dan Harga Modal sudah diisi lengkap.',
        },
      });
    }
    return res.status(400).json({ error: { message: code || 'Gagal memperbarui produk VPS.' } });
  }
});

app.post('/api/admin/vps/orders/:id/activate', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = activateVpsOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { message: 'Data aktivasi VPS tidak valid.', details: parsed.error.flatten().fieldErrors },
    });
  }
  try {
    const service = await vpsService.activateOrderManually({
      orderId: req.params.id,
      adminId: req.user!.id,
      ...parsed.data,
    });
    return res.status(201).json({ service });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND') return res.status(404).json({ error: { message: 'Pesanan VPS tidak ditemukan.' } });
    if (code === 'ORDER_NOT_PAID') {
      return res.status(400).json({ error: { message: 'Pesanan belum dibayar. Tidak dapat diaktifkan.' } });
    }
    if (code === 'ALREADY_ACTIVATED') {
      return res.status(409).json({ error: { message: 'Pesanan VPS sudah pernah diaktifkan.' } });
    }
    return res.status(500).json({ error: { message: 'Gagal mengaktifkan VPS.' } });
  }
});

app.patch('/api/admin/vps/orders/:id/status', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = updateVpsOrderStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Status pesanan tidak valid.' } });
  }
  try {
    const order = await vpsService.updateOrderStatus({
      orderId: req.params.id,
      adminId: req.user!.id,
      ...parsed.data,
    });
    return res.json({ order });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND') return res.status(404).json({ error: { message: 'Pesanan tidak ditemukan.' } });
    return res.status(500).json({ error: { message: 'Gagal memperbarui status pesanan.' } });
  }
});

app.post('/api/admin/vps/renewals/:id/complete', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    newExpiresAt: z.string().min(8),
    adminNote: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: 'Tanggal kedaluwarsa baru wajib diisi.' } });
  }
  try {
    const result = await vpsService.completeRenewalManually({
      renewalId: req.params.id,
      adminId: req.user!.id,
      newExpiresAt: parsed.data.newExpiresAt,
      adminNote: parsed.data.adminNote,
    });
    return res.json(result);
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'RENEWAL_NOT_FOUND') return res.status(404).json({ error: { message: 'Perpanjangan tidak ditemukan.' } });
    if (code === 'RENEWAL_NOT_PAID') return res.status(400).json({ error: { message: 'Invoice perpanjangan belum dibayar.' } });
    if (code === 'ALREADY_COMPLETED') return res.status(409).json({ error: { message: 'Perpanjangan sudah selesai diproses.' } });
    return res.status(500).json({ error: { message: 'Gagal memproses perpanjangan.' } });
  }
});

app.get('/api/admin/export/project', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const projectRoot = path.resolve(__dirname);
  const archiveName = `nexora-ai-project-${new Date().toISOString().slice(0, 10)}.tar.gz`;

  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="${archiveName}"`);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  const tarArgs = [
    '-czf',
    '-',
    '--exclude=./node_modules',
    '--exclude=./dist',
    '--exclude=./.git',
    '--exclude=./data',
    '--exclude=./.env',
    '--exclude=./.env.local',
    '--exclude=./.env.production',
    '--exclude=./.env.*.local',
    '--exclude=./nexora-ai-deployment.zip',
    '--exclude=./*.log',
    '.',
  ];

  const tarProc = spawn('tar', tarArgs, {
    cwd: projectRoot,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let closed = false;
  const cleanup = () => {
    if (!closed) {
      closed = true;
      if (!tarProc.killed) {
        tarProc.kill('SIGTERM');
      }
    }
  };

  res.on('close', () => {
    if (!res.writableEnded) {
      cleanup();
    }
  });

  let stderrBuf = '';
  tarProc.stderr.on('data', (chunk: Buffer) => {
    if (stderrBuf.length < 2048) {
      stderrBuf += chunk.toString('utf8');
    }
  });

  tarProc.on('error', () => {
    cleanup();
    if (!res.headersSent) {
      res.status(500).json({ error: { message: 'Gagal membuat arsip project.' } });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  tarProc.on('close', (code) => {
    closed = true;
    if (code !== 0 && code !== null && !res.headersSent) {
      console.error('Export tar exited with code', code, stderrBuf);
      res.status(500).json({ error: { message: 'Gagal mengekspor arsip project.' } });
    }
  });

  tarProc.stdout.pipe(res);
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: { message: 'Endpoint not found.' } });
});

async function startServer() {
  await authService.ensureEnvAdmin();
  modelSyncService.startScheduler();

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA AI server running on http://localhost:${PORT}`);
  });
}

void startServer();
