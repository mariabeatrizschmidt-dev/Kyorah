-- Kyorah initial schema for Neon PostgreSQL.
-- Run manually in Neon SQL Editor after DATABASE_URL is configured.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject TEXT UNIQUE NOT NULL,
  email TEXT,
  display_name TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New conversation',
  model_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS model_id TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS provider_model TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS provider_usage JSONB;

CREATE TABLE IF NOT EXISTS conversation_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  extracted_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE conversation_attachments ALTER COLUMN conversation_id DROP NOT NULL;
ALTER TABLE conversation_attachments
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES app_users(id) ON DELETE CASCADE;
ALTER TABLE conversation_attachments
  ADD COLUMN IF NOT EXISTS message_id UUID REFERENCES messages(id) ON DELETE CASCADE;
ALTER TABLE conversation_attachments ADD COLUMN IF NOT EXISTS sha256 TEXT;
ALTER TABLE conversation_attachments
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE conversation_attachments
  ADD COLUMN IF NOT EXISTS processing_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE conversation_attachments
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'chat';
ALTER TABLE conversation_attachments ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS conversation_attachment_blobs (
  attachment_id UUID PRIMARY KEY
    REFERENCES conversation_attachments(id) ON DELETE CASCADE,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL DEFAULT 'origin'
    CHECK (plan_id IN ('origin', 'ascend', 'elite', 'sommet')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'trialing', 'past_due', 'canceled')),
  provider TEXT,
  provider_subscription_id TEXT,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT DATE_TRUNC('month', NOW()),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (DATE_TRUNC('month', NOW()) + INTERVAL '1 month'),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  canceled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
ALTER TABLE subscriptions
  ADD CONSTRAINT subscriptions_status_check
  CHECK (status IN ('active', 'trialing', 'past_due', 'canceled', 'expired'));

CREATE TABLE IF NOT EXISTS subscription_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL
    CHECK (event_type IN ('created', 'plan_changed', 'renewed', 'canceled', 'expired', 'payment_status_changed')),
  previous_plan_id TEXT,
  plan_id TEXT NOT NULL,
  previous_status TEXT,
  status TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('system', 'payment_provider', 'admin')),
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency CHAR(3) NOT NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_payment_id)
);

CREATE TABLE IF NOT EXISTS payment_provider_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  payload_sha256 CHAR(64) NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  processing_status TEXT NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processing', 'processed', 'failed')),
  error_code TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS usage_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  billing_period_start TIMESTAMPTZ NOT NULL,
  billing_period_end TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, resource_type, resource_id, billing_period_start)
);

CREATE TABLE IF NOT EXISTS usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity >= 0),
  weight NUMERIC(12,3) NOT NULL DEFAULT 1,
  billing_period_start TIMESTAMPTZ NOT NULL,
  billing_period_end TIMESTAMPTZ NOT NULL,
  success BOOLEAN NOT NULL,
  reservation_status TEXT NOT NULL DEFAULT 'settled'
    CHECK (reservation_status IN ('reserved', 'settled', 'released')),
  reservation_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, request_id)
);

ALTER TABLE usage_events ADD COLUMN IF NOT EXISTS reservation_status TEXT NOT NULL DEFAULT 'settled'
  CHECK (reservation_status IN ('reserved', 'settled', 'released'));
ALTER TABLE usage_events ADD COLUMN IF NOT EXISTS reservation_expires_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS usage_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  resource_type TEXT NOT NULL,
  threshold INTEGER NOT NULL CHECK (threshold IN (50, 80, 90, 100)),
  billing_period_start TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, resource_type, threshold, billing_period_start)
);

CREATE TABLE IF NOT EXISTS user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  category TEXT NOT NULL
    CHECK (category IN ('account_security', 'credits_plans', 'platform', 'ai_processing', 'system')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  UNIQUE (user_id, event_key)
);

CREATE TABLE IF NOT EXISTS wimi_generations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  model_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started'
    CHECK (status IN ('started', 'completed', 'failed')),
  provider_status INTEGER,
  image_persisted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, request_id)
);

ALTER TABLE wimi_generations
  ADD COLUMN IF NOT EXISTS attachment_id UUID
    REFERENCES conversation_attachments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS conversations_user_updated_idx
  ON conversations(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS attachments_conversation_created_idx
  ON conversation_attachments(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS attachments_user_created_idx
  ON conversation_attachments(user_id, created_at DESC)
  WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS attachments_staged_expiry_idx
  ON conversation_attachments(user_id, expires_at)
  WHERE conversation_id IS NULL;
CREATE INDEX IF NOT EXISTS subscriptions_period_idx
  ON subscriptions(user_id, current_period_start, current_period_end);
CREATE INDEX IF NOT EXISTS usage_balances_lookup_idx
  ON usage_balances(user_id, billing_period_start, resource_type, resource_id);
CREATE INDEX IF NOT EXISTS usage_events_lookup_idx
  ON usage_events(user_id, billing_period_start, resource_type, resource_id);
CREATE INDEX IF NOT EXISTS usage_events_pending_expiry_idx
  ON usage_events(user_id, reservation_expires_at)
  WHERE reservation_status = 'reserved';
CREATE INDEX IF NOT EXISTS subscription_history_user_created_idx
  ON subscription_history(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payment_records_user_created_idx
  ON payment_records(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wimi_generations_user_created_idx
  ON wimi_generations(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS user_notifications_user_created_idx
  ON user_notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS user_notifications_unread_idx
  ON user_notifications(user_id, created_at DESC)
  WHERE read_at IS NULL;

-- Long-term user memory. Memory is opt-in and isolated by app_users.id.
CREATE TABLE IF NOT EXISTS user_memory_settings (
  user_id UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  memory_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'general',
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2000),
  importance SMALLINT NOT NULL DEFAULT 3 CHECK (importance BETWEEN 1 AND 5),
  source TEXT NOT NULL DEFAULT 'user'
    CHECK (source IN ('user', 'assistant', 'system', 'imported')),
  source_conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS user_memories_user_updated_idx
  ON user_memories(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS user_memories_user_category_idx
  ON user_memories(user_id, category, importance DESC);