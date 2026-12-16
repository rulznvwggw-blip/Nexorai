import crypto from 'node:crypto';
import { dbStore, type ApiKeyRecord } from '../db/store.ts';
import { generateApiKey, hashApiKey } from '../security.ts';

export interface SafeApiKey {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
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

function toSafeApiKey(record: ApiKeyRecord): SafeApiKey {
  return {
    id: record.id,
    userId: record.userId,
    name: record.name,
    keyPrefix: record.keyPrefix,
    status: record.status,
    usageLimitIdr: record.usageLimitIdr,
    usedIdr: record.usedIdr,
    requestCount: record.requestCount,
    totalInputTokens: record.totalInputTokens,
    totalOutputTokens: record.totalOutputTokens,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt,
    revokedAt: record.revokedAt,
  };
}

export class ApiKeyService {
  async createKey(params: {
    userId: string;
    name: string;
    usageLimitIdr?: number | null;
  }): Promise<{ apiKey: SafeApiKey; secret: string }> {
    const generated = generateApiKey();
    const now = new Date().toISOString();

    const apiKey = await dbStore.runTransaction((draft) => {
      const record: ApiKeyRecord = {
        id: crypto.randomUUID(),
        userId: params.userId,
        name: params.name.trim(),
        keyPrefix: generated.keyPrefix,
        keyHash: generated.keyHash, // NEVER stores plaintext secret
        status: 'active',
        usageLimitIdr:
          params.usageLimitIdr !== undefined && params.usageLimitIdr !== null
            ? Math.trunc(params.usageLimitIdr)
            : null,
        usedIdr: 0,
        requestCount: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        createdAt: now,
        lastUsedAt: null,
        revokedAt: null,
      };
      draft.apiKeys.unshift(record);
      return toSafeApiKey(record);
    });

    return { apiKey, secret: generated.plaintext };
  }

  listUserKeys(userId: string): SafeApiKey[] {
    return dbStore
      .read()
      .apiKeys.filter((k) => k.userId === userId)
      .map(toSafeApiKey);
  }

  listAllKeys(): SafeApiKey[] {
    return dbStore.read().apiKeys.map(toSafeApiKey);
  }

  async revokeKey(params: {
    keyId: string;
    userId: string;
    isAdmin?: boolean;
  }): Promise<SafeApiKey> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const record = draft.apiKeys.find((k) => k.id === params.keyId);
      if (!record) throw new Error('KEY_NOT_FOUND');
      if (!params.isAdmin && record.userId !== params.userId) {
        throw new Error('FORBIDDEN');
      }
      record.status = 'revoked';
      record.revokedAt = now;
      return toSafeApiKey(record);
    });
  }

  async rotateKey(params: {
    keyId: string;
    userId: string;
  }): Promise<{ apiKey: SafeApiKey; secret: string }> {
    const generated = generateApiKey();
    const now = new Date().toISOString();

    const apiKey = await dbStore.runTransaction((draft) => {
      const record = draft.apiKeys.find((k) => k.id === params.keyId);
      if (!record) throw new Error('KEY_NOT_FOUND');
      if (record.userId !== params.userId) throw new Error('FORBIDDEN');

      record.keyPrefix = generated.keyPrefix;
      record.keyHash = generated.keyHash;
      record.status = 'active';
      record.revokedAt = null;
      return toSafeApiKey(record);
    });

    return { apiKey, secret: generated.plaintext };
  }

  /**
   * Constant-time API key verification against stored SHA-256 hashes.
   */
  verifyPlaintextKey(plaintext: string): ApiKeyRecord | null {
    if (!plaintext || !plaintext.startsWith('sk-nexora-')) return null;
    const candidateBuf = Buffer.from(hashApiKey(plaintext), 'hex');
    const snapshot = dbStore.read();

    let matched: ApiKeyRecord | null = null;
    for (const key of snapshot.apiKeys) {
      const storedBuf = Buffer.from(key.keyHash, 'hex');
      if (
        storedBuf.length === candidateBuf.length &&
        crypto.timingSafeEqual(storedBuf, candidateBuf)
      ) {
        matched = key;
      }
    }

    if (!matched || matched.status !== 'active') return null;
    return matched;
  }

  async touchKeyUsage(params: {
    keyId: string;
    inputTokens: number;
    outputTokens: number;
    costIdr: number;
  }): Promise<void> {
    const now = new Date().toISOString();
    await dbStore.runTransaction((draft) => {
      const key = draft.apiKeys.find((k) => k.id === params.keyId);
      if (!key) return;
      key.lastUsedAt = now;
      key.requestCount += 1;
      key.totalInputTokens += Math.max(0, Math.trunc(params.inputTokens));
      key.totalOutputTokens += Math.max(0, Math.trunc(params.outputTokens));
      key.usedIdr += Math.max(0, Math.trunc(params.costIdr));
    });
  }
}

export const apiKeyService = new ApiKeyService();
