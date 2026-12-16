-- NEXORA AI — Phase 4 PostgreSQL Migration
-- Adds global token pricing (default Rp60.000 / 100M tokens = Rp600 / 1M),
-- per-model pricing overrides, pricing audit history, and billing snapshots on usage_logs.

BEGIN;

-- 1. Global token pricing configuration
CREATE TABLE IF NOT EXISTS global_pricing (
  id                          TEXT PRIMARY KEY DEFAULT 'default',
  base_input_price_per_1m     BIGINT NOT NULL DEFAULT 600 CHECK (base_input_price_per_1m >= 0),
  base_output_price_per_1m    BIGINT NOT NULL DEFAULT 600 CHECK (base_output_price_per_1m >= 0),
  default_margin_percent      NUMERIC(8, 4) NOT NULL DEFAULT 0 CHECK (default_margin_percent >= 0),
  updated_by                  UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO global_pricing (id, base_input_price_per_1m, base_output_price_per_1m, default_margin_percent)
VALUES ('default', 600, 600, 0)
ON CONFLICT (id) DO NOTHING;

-- 2. Per-model custom pricing overrides (takes priority over global when active = TRUE)
CREATE TABLE IF NOT EXISTS model_pricing_overrides (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id                    TEXT NOT NULL UNIQUE,
  input_price_per_1m          BIGINT NOT NULL CHECK (input_price_per_1m >= 0),
  output_price_per_1m         BIGINT NOT NULL CHECK (output_price_per_1m >= 0),
  margin_percent              NUMERIC(8, 4) NOT NULL DEFAULT 0 CHECK (margin_percent >= 0),
  is_active                   BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by                  UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_model_pricing_overrides_active ON model_pricing_overrides (is_active);

-- 3. Immutable price change audit log
CREATE TABLE IF NOT EXISTS price_change_history (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope                       TEXT NOT NULL CHECK (scope IN ('global', 'model')),
  model_id                    TEXT,
  previous_input_per_1m       BIGINT,
  previous_output_per_1m      BIGINT,
  new_input_per_1m            BIGINT NOT NULL,
  new_output_per_1m           BIGINT NOT NULL,
  margin_percent              NUMERIC(8, 4),
  is_active                   BOOLEAN,
  changed_by                  UUID REFERENCES users(id) ON DELETE SET NULL,
  reason                      TEXT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_change_history_created ON price_change_history (created_at DESC);

-- 4. Pricing snapshot columns on usage_logs (preserves historical billing rates)
ALTER TABLE usage_logs
  ADD COLUMN IF NOT EXISTS snapshot_input_price_per_1m BIGINT,
  ADD COLUMN IF NOT EXISTS snapshot_output_price_per_1m BIGINT,
  ADD COLUMN IF NOT EXISTS snapshot_pricing_source TEXT
    CHECK (snapshot_pricing_source IS NULL OR snapshot_pricing_source IN ('global', 'model_override'));

COMMIT;
