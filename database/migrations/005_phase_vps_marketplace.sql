-- PHASE VPS: VPS Marketplace & Manual Admin Activation
-- Tables: vps_categories, vps_products, vps_orders, vps_services,
--         vps_renewals, vps_credentials, vps_activation_logs, vps_admin_logs

CREATE TABLE IF NOT EXISTS vps_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  is_available BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vps_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES vps_categories(id) ON DELETE RESTRICT,
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  cpu_vcpu INT NOT NULL CHECK (cpu_vcpu > 0),
  ram_gb NUMERIC(6,2) NOT NULL CHECK (ram_gb > 0),
  storage_gb INT NOT NULL CHECK (storage_gb > 0),
  ip_type VARCHAR(40) NOT NULL, -- 'NAT IPv4' | 'Dedicated IPv4' | 'Windows RDP'
  bandwidth_info VARCHAR(120),
  os_options JSONB NOT NULL DEFAULT '[]'::jsonb,
  windows_version VARCHAR(120),
  location VARCHAR(120),
  provider_name VARCHAR(120),
  base_cost_idr BIGINT NOT NULL CHECK (base_cost_idr >= 0),
  ip_addon_cost_idr BIGINT NOT NULL DEFAULT 0 CHECK (ip_addon_cost_idr >= 0),
  markup_idr BIGINT NOT NULL DEFAULT 7000 CHECK (markup_idr >= 0),
  sell_price_idr BIGINT NOT NULL CHECK (sell_price_idr >= 0),
  duration_days INT NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  stock_count INT,
  badge VARCHAR(32), -- 'POPULER' | 'HEMAT' | NULL
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vps_products_category ON vps_products(category_id);
CREATE INDEX IF NOT EXISTS idx_vps_products_active ON vps_products(is_active);

CREATE TABLE IF NOT EXISTS vps_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(64) UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES vps_products(id) ON DELETE RESTRICT,
  service_name VARCHAR(120) NOT NULL,
  requested_os VARCHAR(120) NOT NULL,
  requested_username VARCHAR(64) NOT NULL,
  requested_auth_method VARCHAR(32) NOT NULL, -- 'password' | 'ssh_key'
  requested_ssh_public_key TEXT,
  customer_note TEXT,
  duration_days INT NOT NULL DEFAULT 30,
  -- Immutable price snapshot at purchase time
  snapshot_product_name VARCHAR(120) NOT NULL,
  snapshot_category_slug VARCHAR(64) NOT NULL,
  snapshot_cpu_vcpu INT NOT NULL,
  snapshot_ram_gb NUMERIC(6,2) NOT NULL,
  snapshot_storage_gb INT NOT NULL,
  snapshot_ip_type VARCHAR(40) NOT NULL,
  snapshot_base_cost_idr BIGINT NOT NULL,
  snapshot_ip_addon_cost_idr BIGINT NOT NULL,
  snapshot_markup_idr BIGINT NOT NULL,
  snapshot_total_price_idr BIGINT NOT NULL,
  -- Payment tracking (separated from service provisioning)
  payment_status VARCHAR(32) NOT NULL DEFAULT 'UNPAID', -- 'UNPAID' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED'
  paykita_order_id VARCHAR(120),
  paykita_reference VARCHAR(120) UNIQUE,
  paykita_pay_amount BIGINT,
  qris_string TEXT,
  checkout_url TEXT,
  payment_expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  -- Manual activation status
  status VARCHAR(40) NOT NULL DEFAULT 'UNPAID', -- 'UNPAID' | 'PAID_PENDING_ACTIVATION' | 'PROCESSING' | 'ACTIVE' | 'REJECTED' | 'EXPIRED' | 'SUSPENDED'
  admin_internal_note TEXT,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vps_orders_user ON vps_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_vps_orders_status ON vps_orders(status);
CREATE INDEX IF NOT EXISTS idx_vps_orders_paykita_ref ON vps_orders(paykita_reference);

CREATE TABLE IF NOT EXISTS vps_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE NOT NULL REFERENCES vps_orders(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES vps_products(id) ON DELETE RESTRICT,
  service_name VARCHAR(120) NOT NULL,
  provider_name VARCHAR(120) NOT NULL,
  provider_vps_id VARCHAR(120) NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  ssh_port INT NOT NULL DEFAULT 22,
  username VARCHAR(64) NOT NULL,
  operating_system VARCHAR(120) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | 'TERMINATED'
  customer_note TEXT,
  activated_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  activated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vps_services_user ON vps_services(user_id);
CREATE INDEX IF NOT EXISTS idx_vps_services_status ON vps_services(status);

-- Encrypted credentials separated from service record (AES-256-GCM)
CREATE TABLE IF NOT EXISTS vps_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID UNIQUE NOT NULL REFERENCES vps_services(id) ON DELETE CASCADE,
  encrypted_payload TEXT NOT NULL,
  iv VARCHAR(64) NOT NULL,
  auth_tag VARCHAR(64) NOT NULL,
  key_version VARCHAR(16) NOT NULL DEFAULT 'v1',
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vps_renewals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID NOT NULL REFERENCES vps_services(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  invoice_number VARCHAR(64) UNIQUE NOT NULL,
  duration_days INT NOT NULL DEFAULT 30,
  snapshot_price_idr BIGINT NOT NULL,
  payment_status VARCHAR(32) NOT NULL DEFAULT 'UNPAID',
  paykita_order_id VARCHAR(120),
  paykita_reference VARCHAR(120) UNIQUE,
  paykita_pay_amount BIGINT,
  qris_string TEXT,
  checkout_url TEXT,
  payment_expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  status VARCHAR(40) NOT NULL DEFAULT 'UNPAID', -- 'UNPAID' | 'PAID_PENDING_ADMIN' | 'COMPLETED' | 'REJECTED'
  previous_expires_at TIMESTAMPTZ NOT NULL,
  new_expires_at TIMESTAMPTZ,
  admin_note TEXT,
  processed_by UUID REFERENCES users(id),
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vps_renewals_service ON vps_renewals(service_id);
CREATE INDEX IF NOT EXISTS idx_vps_renewals_user ON vps_renewals(user_id);

CREATE TABLE IF NOT EXISTS vps_activation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES vps_orders(id) ON DELETE SET NULL,
  service_id UUID REFERENCES vps_services(id) ON DELETE SET NULL,
  action VARCHAR(64) NOT NULL,
  previous_status VARCHAR(40),
  new_status VARCHAR(40),
  actor_id UUID REFERENCES users(id),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vps_admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES users(id),
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(64) NOT NULL,
  target_id VARCHAR(128) NOT NULL,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vps_admin_logs_target ON vps_admin_logs(target_type, target_id);
