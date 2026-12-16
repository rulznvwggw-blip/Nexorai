import crypto from 'node:crypto';

const API_KEY_PREFIX = 'sk-nexora-';
const PEPPER = process.env.API_KEY_PEPPER || '';

/**
 * Generates a cryptographically secure customer API key.
 * Returns plaintext ONCE (for display at creation) plus prefix and hash for storage.
 */
export function generateApiKey(): {
  plaintext: string;
  keyPrefix: string;
  keyHash: string;
} {
  const randomBytes = crypto.randomBytes(24).toString('base64url');
  const plaintext = `${API_KEY_PREFIX}${randomBytes}`;
  const keyPrefix = `${plaintext.slice(0, 14)}...`;
  const keyHash = hashApiKey(plaintext);
  return { plaintext, keyPrefix, keyHash };
}

/**
 * Computes a deterministic SHA-256 HMAC/hash of an API key for constant-time DB lookup.
 */
export function hashApiKey(plaintext: string): string {
  return crypto
    .createHash('sha256')
    .update(`${PEPPER}:${plaintext}`)
    .digest('hex');
}

/**
 * Hashes a user password with scrypt and a random 16-byte salt (for VPS PostgreSQL auth).
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/**
 * Constant-time password verification against a stored scrypt hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, original);
}

/**
 * Computes prepaid billing cost in IDR using exact formula:
 * inputCost = (inputTokens / 1_000_000) * inputPricePer1M
 * outputCost = (outputTokens / 1_000_000) * outputPricePer1M
 */
export function calculateTokenCostIdr(params: {
  inputTokens: number;
  outputTokens: number;
  inputPricePer1M: number;
  outputPricePer1M: number;
}): { inputCostIdr: number; outputCostIdr: number; totalCostIdr: number } {
  const inputCostIdr = (Math.max(0, params.inputTokens) / 1_000_000) * Math.max(0, params.inputPricePer1M);
  const outputCostIdr = (Math.max(0, params.outputTokens) / 1_000_000) * Math.max(0, params.outputPricePer1M);
  const totalCostIdr = inputCostIdr + outputCostIdr;
  return { inputCostIdr, outputCostIdr, totalCostIdr };
}
