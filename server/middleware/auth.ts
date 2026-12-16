import type { Request, Response, NextFunction } from 'express';
import { authService, type SafeUser } from '../services/authService.ts';
import { apiKeyService } from '../services/apiKeyService.ts';
import type { ApiKeyRecord } from '../db/store.ts';

export const SESSION_COOKIE_NAME = 'nexora_session';

export interface AuthenticatedRequest extends Request {
  user?: SafeUser;
  sessionToken?: string;
  apiKey?: ApiKeyRecord;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export function setSessionCookie(res: Response, token: string, expiresAtIso: string): void {
  const maxAgeSec = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - Date.now()) / 1000));
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 */
export function verifyCsrfOrigin(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const origin = req.headers.origin;
  const xRequestedWith = req.headers['x-requested-with'];
  if (xRequestedWith) {
    return next();
  }
  if (!origin) {
    return next();
  }
  try {
    const originHost = new URL(origin).host;
    const expectedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0].trim() || req.headers.host;
    if (expectedHost && originHost === expectedHost) {
      return next();
    }
  } catch {
    // Reject invalid origin header
  }
  return res.status(403).json({
    error: { message: 'CSRF origin check failed.', code: 'csrf_rejected' },
  });
}

/**
 * Authenticates a user from HttpOnly session cookie (or optional Bearer session token).
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const cookies = parseCookieHeader(req.headers.cookie);
  const tokenFromCookie = cookies[SESSION_COOKIE_NAME];
  const authHeader = req.headers.authorization || '';
  const tokenFromHeader = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const token = tokenFromCookie || tokenFromHeader;
  if (!token) {
    return res.status(401).json({
      error: { message: 'Authentication required.', code: 'unauthorized' },
    });
  }

  const user = authService.getUserBySessionToken(token);
  if (!user) {
    return res.status(401).json({
      error: { message: 'Session is invalid or expired.', code: 'invalid_session' },
    });
  }

  req.user = user;
  req.sessionToken = token;
  return next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({
        error: { message: 'Administrator access required.', code: 'forbidden' },
      });
    }
    return next();
  });
}

/**
 * Authenticates customer API gateway calls via Bearer sk-nexora-... API key.
 */
export function requireCustomerApiKey(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: {
        message: 'Missing Authorization Bearer API key.',
        type: 'authentication_error',
        code: 'invalid_api_key',
      },
    });
  }
  const key = authHeader.slice(7).trim();
  const record = apiKeyService.verifyPlaintextKey(key);
  if (!record) {
    return res.status(401).json({
      error: {
        message: 'Invalid or revoked NEXORA API key.',
        type: 'authentication_error',
        code: 'invalid_api_key',
      },
    });
  }
  req.apiKey = record;
  return next();
}
