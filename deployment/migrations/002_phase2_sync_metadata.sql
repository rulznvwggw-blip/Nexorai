-- NEXORA AI — Phase 2 PostgreSQL Migration
-- Adds 9Router synchronization history, model capabilities, and provider health tracking.
-- Safe and idempotent: preserves all Phase 1 tables and usage history.

BEGIN;

-- Extend providers with connection diagnostics
ALTER TABLE providers
  ADD COLUMN IF NOT EXISTS connection_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (connection_status IN ('connected', 'unavailable', 'stale', 'unknown')),
  ADD COLUMN IF NOT EXISTS model_count INTEGER NOT NULL DEFAULT 0 CHECK (model_count >= 0),
  ADD COLUMN IF NOT EXISTS last_checked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error TEXT;

-- Extend models with actual upstream capability flags and token limits
ALTER TABLE models
  ADD COLUMN IF NOT EXISTS max_completion_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS supports_vision BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS supports_reasoning BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS supports_pdf BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS supports_audio BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS supports_video BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS supports_tools BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS supports_search BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS available_upstream BOOLEAN NOT NULL DEFAULT TRUE;

-- Ensure pricing keeps provider costs and customer prices strictly separated
COMMENT ON COLUMN pricing.provider_input_cost_per_1m IS 'Actual upstream provider cost per 1M input tokens (independent of customer price)';
COMMENT ON COLUMN pricing.provider_output_cost_per_1m IS 'Actual upstream provider cost per 1M output tokens (independent of customer price)';
COMMENT ON COLUMN pricing.customer_input_price_per_1m IS 'Customer selling price per 1M input tokens';
COMMENT ON COLUMN pricing.customer_output_price_per_1m IS 'Customer selling price per 1M output tokens';

-- Synchronization run audit table (manual & 30-min scheduled sync)
CREATE TABLE IF NOT EXISTS sync_runs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type      TEXT NOT NULL CHECK (trigger_type IN ('manual', 'scheduled')),
  status            TEXT NOT NULL CHECK (status IN ('success', 'stale', 'failed')),
  models_total      INTEGER NOT NULL DEFAULT 0 CHECK (models_total >= 0),
  models_added      INTEGER NOT NULL DEFAULT 0 CHECK (models_added >= 0),
  models_updated    INTEGER NOT NULL DEFAULT 0 CHECK (models_updated >= 0),
  models_deactivated INTEGER NOT NULL DEFAULT 0 CHECK (models_deactivated >= 0),
  providers_count   INTEGER NOT NULL DEFAULT 0 CHECK (providers_count >= 0),
  duration_ms       INTEGER,
  error_message     TEXT,
  triggered_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  started_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at       TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_started_at ON sync_runs (started_at DESC);

COMMIT;
