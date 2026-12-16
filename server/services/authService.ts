import crypto from 'node:crypto';
import { dbStore, type UserRecord } from '../db/store.ts';
import { hashPassword, verifyPassword } from '../security.ts';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const SESSION_SHORT_MS = 24 * 60 * 60 * 1000; // 1 day
const SESSION_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const RESET_TOKEN_MS = 60 * 60 * 1000; // 1 hour
const VERIFY_TOKEN_MS = 24 * 60 * 60 * 1000; // 24 hours

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface SafeUser {
  id: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  emailVerified: boolean;
  balanceIdr: number;
  createdAt: string;
}

function toSafeUser(user: UserRecord, balanceIdr: number): SafeUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
    balanceIdr: Math.trunc(balanceIdr),
    createdAt: user.createdAt,
  };
}

export class AuthService {
  /**
   * Returns whether an admin account already exists or is configured via env.
   */
  isAdminProvisioned(): boolean {
    if (
      (process.env.NEXORA_ADMIN_EMAIL || '').trim() &&
      (process.env.NEXORA_ADMIN_PASSWORD || '').trim()
    ) {
      return true;
    }
    return dbStore.read().users.some((u) => u.role === 'admin');
  }

  /**
   * Syncs env-configured admin account if NEXORA_ADMIN_EMAIL + NEXORA_ADMIN_PASSWORD are set.
   */
  async ensureEnvAdmin(): Promise<void> {
    const emailRaw = (process.env.NEXORA_ADMIN_EMAIL || '').trim();
    const password = (process.env.NEXORA_ADMIN_PASSWORD || '').trim();
    if (!emailRaw || !password) return;

    const email = normalizeEmail(emailRaw);
    await dbStore.runTransaction((draft) => {
      const existing = draft.users.find((u) => u.email === email);
      const now = new Date().toISOString();
      if (existing) {
        existing.role = 'admin';
        existing.status = 'active';
        existing.passwordHash = hashPassword(password);
        existing.updatedAt = now;
      } else {
        const userId = crypto.randomUUID();
        draft.users.push({
          id: userId,
          email,
          passwordHash: hashPassword(password),
          displayName: 'Administrator',
          role: 'admin',
          status: 'active',
          emailVerified: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          createdAt: now,
          updatedAt: now,
        });
        draft.balances.push({
          id: crypto.randomUUID(),
          userId,
          availableBalance: 0,
          updatedAt: now,
        });
      }
    });
  }

  /**
   * One-time atomic bootstrap for first administrator when env admin secrets are unset.
   * Locks itself permanently once any admin exists.
   */
  async bootstrapAdmin(params: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<SafeUser> {
    if (this.isAdminProvisioned()) {
      throw new Error('ADMIN_ALREADY_PROVISIONED');
    }

    const email = normalizeEmail(params.email);
    const passwordHash = hashPassword(params.password);
    const now = new Date().toISOString();

    return dbStore.runTransaction((draft) => {
      if (draft.users.some((u) => u.role === 'admin')) {
        throw new Error('ADMIN_ALREADY_PROVISIONED');
      }
      if (draft.users.some((u) => u.email === email)) {
        throw new Error('EMAIL_EXISTS');
      }

      const userId = crypto.randomUUID();
      const user: UserRecord = {
        id: userId,
        email,
        passwordHash,
        displayName: params.displayName.trim(),
        role: 'admin',
        status: 'active',
        emailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        createdAt: now,
        updatedAt: now,
      };
      draft.users.push(user);
      draft.balances.push({
        id: crypto.randomUUID(),
        userId,
        availableBalance: 0,
        updatedAt: now,
      });
      draft.adminLogs.unshift({
        id: crypto.randomUUID(),
        adminId: userId,
        action: 'bootstrap_admin',
        targetType: 'user',
        targetId: userId,
        reason: 'One-time first-run administrator provisioning',
        metadata: {},
        createdAt: now,
      });
      return toSafeUser(user, 0);
    });
  }

  /**
   * Standard customer registration. Role is ALWAYS forced to 'user'.
   */
  async register(params: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<{ user: SafeUser; verificationToken: string }> {
    const email = normalizeEmail(params.email);
    const passwordHash = hashPassword(params.password);
    const now = new Date().toISOString();
    const rawVerifyToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = sha256(rawVerifyToken);

    const user = await dbStore.runTransaction((draft) => {
      if (draft.users.some((u) => u.email === email)) {
        throw new Error('EMAIL_EXISTS');
      }

      const userId = crypto.randomUUID();
      const created: UserRecord = {
        id: userId,
        email,
        passwordHash,
        displayName: params.displayName.trim(),
        role: 'user', // Strictly hardcoded: never accept role from client
        status: 'active',
        emailVerified: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        createdAt: now,
        updatedAt: now,
      };
      draft.users.push(created);
      draft.balances.push({
        id: crypto.randomUUID(),
        userId,
        availableBalance: 0,
        updatedAt: now,
      });
      draft.emailVerificationTokens.push({
        id: crypto.randomUUID(),
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + VERIFY_TOKEN_MS).toISOString(),
        usedAt: null,
        createdAt: now,
      });
      return toSafeUser(created, 0);
    });

    return { user, verificationToken: rawVerifyToken };
  }

  /**
   * Authenticates email + password with brute-force lockout protection.
   */
  async login(params: {
    email: string;
    password: string;
    rememberMe?: boolean;
    userAgent?: string;
    ipAddress?: string;
  }): Promise<{ user: SafeUser; sessionToken: string; expiresAt: string }> {
    const email = normalizeEmail(params.email);
    const rememberMe = Boolean(params.rememberMe);

    return dbStore.runTransaction((draft) => {
      const user = draft.users.find((u) => u.email === email);
      if (!user) {
        throw new Error('INVALID_CREDENTIALS');
      }
      if (user.status === 'suspended') {
        throw new Error('ACCOUNT_SUSPENDED');
      }

      if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
        throw new Error('ACCOUNT_LOCKED');
      }

      const valid = verifyPassword(params.password, user.passwordHash);
      const now = new Date().toISOString();

      if (!valid) {
        user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
        if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
          user.lockedUntil = new Date(Date.now() + LOCK_DURATION_MS).toISOString();
          user.failedLoginAttempts = 0;
        }
        user.updatedAt = now;
        throw new Error('INVALID_CREDENTIALS');
      }

      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
      user.updatedAt = now;

      const sessionToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = sha256(sessionToken);
      const expiresAt = new Date(
        Date.now() + (rememberMe ? SESSION_REMEMBER_MS : SESSION_SHORT_MS)
      ).toISOString();

      draft.sessions.push({
        id: crypto.randomUUID(),
        userId: user.id,
        tokenHash,
        rememberMe,
        userAgent: params.userAgent?.slice(0, 240) || null,
        ipAddress: params.ipAddress?.slice(0, 64) || null,
        expiresAt,
        revokedAt: null,
        createdAt: now,
      });

      const balance = draft.balances.find((b) => b.userId === user.id);
      return {
        user: toSafeUser(user, balance?.availableBalance ?? 0),
        sessionToken,
        expiresAt,
      };
    });
  }

  getUserBySessionToken(rawToken: string): SafeUser | null {
    if (!rawToken) return null;
    const tokenHash = sha256(rawToken);
    const snapshot = dbStore.read();
    const session = snapshot.sessions.find(
      (s) => s.tokenHash === tokenHash && !s.revokedAt
    );
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() <= Date.now()) return null;

    const user = snapshot.users.find((u) => u.id === session.userId);
    if (!user || user.status === 'suspended') return null;

    const balance = snapshot.balances.find((b) => b.userId === user.id);
    return toSafeUser(user, balance?.availableBalance ?? 0);
  }

  async revokeSession(rawToken: string): Promise<void> {
    if (!rawToken) return;
    const tokenHash = sha256(rawToken);
    await dbStore.runTransaction((draft) => {
      const session = draft.sessions.find((s) => s.tokenHash === tokenHash && !s.revokedAt);
      if (session) {
        session.revokedAt = new Date().toISOString();
      }
    });
  }

  async createPasswordResetToken(emailRaw: string): Promise<{ token: string | null }> {
    const email = normalizeEmail(emailRaw);
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = sha256(rawToken);
    const now = new Date().toISOString();

    return dbStore.runTransaction((draft) => {
      const user = draft.users.find((u) => u.email === email && u.status === 'active');
      if (!user) return { token: null };

      draft.passwordResetTokens.push({
        id: crypto.randomUUID(),
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + RESET_TOKEN_MS).toISOString(),
        usedAt: null,
        createdAt: now,
      });
      return { token: rawToken };
    });
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const tokenHash = sha256(rawToken);
    const now = new Date().toISOString();

    await dbStore.runTransaction((draft) => {
      const record = draft.passwordResetTokens.find(
        (t) => t.tokenHash === tokenHash && !t.usedAt
      );
      if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
        throw new Error('INVALID_OR_EXPIRED_TOKEN');
      }

      const user = draft.users.find((u) => u.id === record.userId);
      if (!user) throw new Error('INVALID_OR_EXPIRED_TOKEN');

      user.passwordHash = hashPassword(newPassword);
      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
      user.updatedAt = now;
      record.usedAt = now;

      // Revoke all existing sessions for security
      for (const s of draft.sessions) {
        if (s.userId === user.id && !s.revokedAt) {
          s.revokedAt = now;
        }
      }
    });
  }

  async verifyEmailToken(rawToken: string): Promise<void> {
    const tokenHash = sha256(rawToken);
    const now = new Date().toISOString();

    await dbStore.runTransaction((draft) => {
      const record = draft.emailVerificationTokens.find(
        (t) => t.tokenHash === tokenHash && !t.usedAt
      );
      if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
        throw new Error('INVALID_OR_EXPIRED_TOKEN');
      }

      const user = draft.users.find((u) => u.id === record.userId);
      if (!user) throw new Error('INVALID_OR_EXPIRED_TOKEN');

      user.emailVerified = true;
      user.updatedAt = now;
      record.usedAt = now;
    });
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    const now = new Date().toISOString();
    await dbStore.runTransaction((draft) => {
      const user = draft.users.find((u) => u.id === userId);
      if (!user) throw new Error('USER_NOT_FOUND');
      if (!verifyPassword(currentPassword, user.passwordHash)) {
        throw new Error('INVALID_CURRENT_PASSWORD');
      }
      user.passwordHash = hashPassword(newPassword);
      user.updatedAt = now;
    });
  }
}

export const authService = new AuthService();
