-- NEXORA AI — Production PostgreSQL Schema (Phase 1 Migration)
-- Designed for VPS deployment with atomic prepaid billing and zero double-billing.
-- Run with: psql -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -f database/schema.sql

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT,
  display_name    TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  email_verified  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users (role, status);

-- 2. balances (1:1 with users, strictly non-negative for prepaid guarantee)
CREATE TABLE IF NOT EXISTS balances (
  user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance_idr     NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (balance_idr >= 0),
  total_deposited NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (total_deposited >= 0),
  total_spent     NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. api_keys (stores SHA-256 hash only, never plaintext secrets)
CREATE TABLE IF NOT EXISTS api_keys (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  key_prefix        TEXT NOT NULL,
  key_hash          TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  usage_limit_idr   NUMERIC(18, 4) CHECK (usage_limit_idr IS NULL OR usage_limit_idr >= 0),
  used_idr          NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (used_idr >= 0),
  last_used_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys (user_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_status ON api_keys (status);

-- 4. providers (synced from 9Router gateway)
CREATE TABLE IF NOT EXISTS providers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'degraded')),
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. models (synced from 9Router gateway)
CREATE TABLE IF NOT EXISTS models (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id         UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  model_id            TEXT NOT NULL UNIQUE,
  display_name        TEXT NOT NULL,
  context_length      INTEGER,
  supports_streaming  BOOLEAN NOT NULL DEFAULT TRUE,
  status              TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('active', 'inactive')),
  metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_models_provider_id ON models (provider_id);
CREATE INDEX IF NOT EXISTS idx_models_status ON models (status);

-- 6. pricing (admin-controlled pricing per 1M tokens + margin tracking)
CREATE TABLE IF NOT EXISTS pricing (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id                    UUID NOT NULL UNIQUE REFERENCES models(id) ON DELETE CASCADE,
  provider_input_cost_per_1m  NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (provider_input_cost_per_1m >= 0),
  provider_output_cost_per_1m NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (provider_output_cost_per_1m >= 0),
  customer_input_price_per_1m NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (customer_input_price_per_1m >= 0),
  customer_output_price_per_1m NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (customer_output_price_per_1m >= 0),
  margin_percent              NUMERIC(8, 4) NOT NULL DEFAULT 0 CHECK (margin_percent >= 0),
  updated_by                  UUID REFERENCES users(id),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. deposits (Indonesian QRIS & payment gateway deposits)
CREATE TABLE IF NOT EXISTS deposits (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider            TEXT NOT NULL,
  external_reference  TEXT NOT NULL UNIQUE,
  amount_idr          NUMERIC(18, 4) NOT NULL CHECK (amount_idr > 0),
  fee_idr             NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (fee_idr >= 0),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed', 'refunded')),
  payment_method      TEXT NOT NULL DEFAULT 'qris',
  qris_payload        TEXT,
  expires_at          TIMESTAMPTZ,
  paid_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON deposits (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits (status);

-- 8. transactions (immutable financial ledger)
CREATE TABLE IF NOT EXISTS transactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  type            TEXT NOT NULL CHECK (type IN ('deposit', 'usage_deduction', 'refund', 'admin_adjustment')),
  amount_idr      NUMERIC(18, 4) NOT NULL,
  balance_before  NUMERIC(18, 4) NOT NULL CHECK (balance_before >= 0),
  balance_after   NUMERIC(18, 4) NOT NULL CHECK (balance_after >= 0),
  reference_id    TEXT NOT NULL UNIQUE,
  description     TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON transactions (user_id, created_at DESC);

-- 9. usage_logs (idempotent per request_id, tracks actual token usage & margin)
CREATE TABLE IF NOT EXISTS usage_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id        TEXT NOT NULL UNIQUE,
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  api_key_id        UUID NOT NULL REFERENCES api_keys(id) ON DELETE RESTRICT,
  model_id          UUID NOT NULL REFERENCES models(id) ON DELETE RESTRICT,
  input_tokens      INTEGER NOT NULL CHECK (input_tokens >= 0),
  output_tokens     INTEGER NOT NULL CHECK (output_tokens >= 0),
  provider_cost_idr NUMERIC(18, 6) NOT NULL CHECK (provider_cost_idr >= 0),
  customer_cost_idr NUMERIC(18, 6) NOT NULL CHECK (customer_cost_idr >= 0),
  margin_idr        NUMERIC(18, 6) NOT NULL,
  status_code       INTEGER NOT NULL,
  is_stream         BOOLEAN NOT NULL DEFAULT FALSE,
  latency_ms        INTEGER,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_user_created ON usage_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_logs_model_created ON usage_logs (model_id, created_at DESC);

-- 10. admin_logs (audit log for every admin action)
CREATE TABLE IF NOT EXISTS admin_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id   UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action          TEXT NOT NULL,
  target_type     TEXT NOT NULL,
  target_id       TEXT NOT NULL,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON admin_logs (created_at DESC);

-- 11. payment_webhooks (idempotency & signature audit log)
CREATE TABLE IF NOT EXISTS payment_webhooks (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider            TEXT NOT NULL,
  idempotency_key     TEXT NOT NULL UNIQUE,
  signature_valid     BOOLEAN NOT NULL,
  event_type          TEXT NOT NULL,
  raw_payload         JSONB NOT NULL,
  processed           BOOLEAN NOT NULL DEFAULT FALSE,
  processed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_webhooks_processed ON payment_webhooks (processed, created_at);

COMMIT;
