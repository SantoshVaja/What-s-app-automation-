-- StatusDesk: Render PostgreSQL Production Schema
-- Compatible with PostgreSQL 15+ on Render

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  description TEXT NOT NULL DEFAULT '',
  base_price NUMERIC(12, 2) NOT NULL CHECK (base_price >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  image_url TEXT NOT NULL DEFAULT '',
  variants JSONB NOT NULL DEFAULT '[]'::jsonb,
  question_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_phone TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT 'Customer',
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp_cloud', 'manual_assisted', 'simulator')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'awaiting_approval', 'completed')),
  selected_product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  collected_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  awaiting_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
  active_draft_order_id UUID,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_customer_channel UNIQUE (customer_phone, channel)
);

CREATE INDEX IF NOT EXISTS idx_conversations_phone ON conversations(customer_phone);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'ai_draft', 'seller_sent', 'system')),
  body TEXT NOT NULL,
  external_message_id TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'sent' CHECK (delivery_status IN ('draft', 'sent', 'delivered', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT NOT NULL UNIQUE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  customer_phone TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  product_sku TEXT NOT NULL,
  selected_variant_id TEXT,
  selected_variant_label TEXT,
  collected_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected', 'cancelled')),
  seller_note TEXT,
  customer_notification_text TEXT,
  customer_notified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_phone);

CREATE TABLE IF NOT EXISTS approval_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  decided_action TEXT CHECK (decided_action IN ('approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_approval_tokens_order ON approval_tokens(order_id);

CREATE TABLE IF NOT EXISTS processed_webhooks (
  message_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  store_name TEXT NOT NULL DEFAULT 'StatusDesk Store',
  default_currency TEXT NOT NULL DEFAULT 'USD',
  whatsapp_mode TEXT NOT NULL DEFAULT 'manual_assisted' CHECK (whatsapp_mode IN ('manual_assisted', 'cloud_api')),
  seller_whatsapp_number TEXT NOT NULL DEFAULT '',
  n8n_order_webhook_url TEXT NOT NULL DEFAULT '',
  n8n_decision_webhook_url TEXT NOT NULL DEFAULT '',
  auto_notify_seller BOOLEAN NOT NULL DEFAULT TRUE,
  admin_password_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Atomic Stock-Safe Order Approval Transaction Reference:
-- BEGIN;
--   SELECT * FROM approval_tokens WHERE token_hash = $1 FOR UPDATE;
--   SELECT * FROM orders WHERE id = $2 FOR UPDATE;
--   SELECT * FROM products WHERE id = $3 FOR UPDATE;
--   -- Verify order.status = 'pending_approval', token unused & unexpired, and product.stock_quantity >= order.quantity
--   UPDATE products SET stock_quantity = stock_quantity - $order_qty, updated_at = NOW() WHERE id = $3;
--   UPDATE orders SET status = 'approved', decided_at = NOW(), updated_at = NOW() WHERE id = $2;
--   UPDATE approval_tokens SET used_at = NOW(), decided_action = 'approved' WHERE id = $1;
-- COMMIT;
