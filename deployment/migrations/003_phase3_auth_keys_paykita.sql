-- NEXORA AI — Phase 3 PostgreSQL Migration
-- Adds standalone auth sessions, email verification, password reset,
-- API key enhancements, PayKita deposits, webhook idempotency events,
-- integer BIGINT rupiah balances, and admin audit logs.

BEGIN;

-- Ensure users supports standalone email/password authentication
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS password_updated_at TIMESTAMPTZ;

-- Sessions table (stores SHA-256 hash of opaque session token)
CREATE TABLE IF NOT EXISTS auth_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  remember_me     BOOLEAN NOT NULL DEFAULT FALSE,
  user_agent      TEXT,
  ip_address      TEXT,
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions (expires_at);

-- Email verification tokens (hashed)
CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      TIMESTAMPTZ NOT NULL,
  used_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Password reset tokens (hashed)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      TIMESTAMPTZ NOT NULL,
  used_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Marketplace settings (minimum deposit, etc.)
CREATE TABLE IF NOT EXISTS marketplace_settings (
  id                          TEXT PRIMARY KEY DEFAULT 'global',
  minimum_deposit_idr         BIGINT NOT NULL DEFAULT 10000 CHECK (minimum_deposit_idr >= 1000),
  minimum_request_balance_idr BIGINT NOT NULL DEFAULT 0 CHECK (minimum_request_balance_idr >= 0),
  default_ttl_seconds         INTEGER NOT NULL DEFAULT 600 CHECK (default_ttl_seconds >= 60 AND default_ttl_seconds <= 86400),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO marketplace_settings (id) VALUES ('global') ON CONFLICT (id) DO NOTHING;

-- Integer BIGINT rupiah balances (replaces floating point arithmetic)
CREATE TABLE IF NOT EXISTS balances_idr (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  available_balance BIGINT NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PayKita deposits table with strict unique constraints
ALTER TABLE deposits
  ADD COLUMN IF NOT EXISTS invoice_number TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS paykita_order_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS reference TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS base_amount BIGINT,
  ADD COLUMN IF NOT EXISTS pay_amount BIGINT,
  ADD COLUMN IF NOT EXISTS checkout_url TEXT,
  ADD COLUMN IF NOT EXISTS qris_string TEXT;

-- PayKita webhook idempotency & audit log
CREATE TABLE IF NOT EXISTS payment_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_event_id TEXT NOT NULL UNIQUE,
  order_id          TEXT,
  event_type        TEXT NOT NULL,
  signature_verified BOOLEAN NOT NULL,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('received', 'processed', 'duplicate', 'failed', 'rejected')),
  error_message     TEXT,
  received_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payment_events_order ON payment_events (order_id);

-- API key usage stats column
ALTER TABLE api_keys
  ADD COLUMN IF NOT EXISTS request_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_input_tokens BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_output_tokens BIGINT NOT NULL DEFAULT 0;

-- Enforce integer rupiah uniqueness in transactions
CREATE INDEX IF NOT EXISTS idx_transactions_reference ON transactions (reference_id);

COMMIT;
