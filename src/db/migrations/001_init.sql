-- BlipPlay v2.0 PostgreSQL Schema (Multi-Tenant Single DB)
-- Run on Render PostgreSQL or Supabase when DATABASE_URL is enabled.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub    TEXT UNIQUE NOT NULL,
  email         TEXT UNIQUE NOT NULL,
  display_name  TEXT NOT NULL DEFAULT '',
  avatar_url    TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan                 TEXT NOT NULL DEFAULT 'free'
                       CHECK (plan IN ('free', 'pro_trial', 'pro_monthly', 'pro_yearly', 'founding')),
  status               TEXT NOT NULL DEFAULT 'free'
                       CHECK (status IN ('free', 'active', 'past_due', 'canceled')),
  provider_customer_id TEXT,
  provider_sub_id      TEXT UNIQUE,
  current_period_end   TIMESTAMPTZ,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id                  UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  yt_region                TEXT NOT NULL DEFAULT 'TH',
  autoplay                 BOOLEAN NOT NULL DEFAULT true,
  keep_screen_awake        BOOLEAN NOT NULL DEFAULT true,
  use_nocookie             BOOLEAN NOT NULL DEFAULT false,
  use_cors_proxy           BOOLEAN NOT NULL DEFAULT false,
  yt_api_key_enc           TEXT,
  google_refresh_token_enc TEXT,
  active_profile_name      TEXT NOT NULL DEFAULT 'default',
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pinned_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_name TEXT NOT NULL DEFAULT 'default',
  item_type    TEXT NOT NULL CHECK (item_type IN ('app', 'channel', 'video', 'iptv')),
  title        TEXT NOT NULL,
  url          TEXT NOT NULL,
  icon_url     TEXT NOT NULL DEFAULT '',
  pinned       BOOLEAN NOT NULL DEFAULT true,
  sort_order   INT NOT NULL DEFAULT 0,
  meta         JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pinned_items_user_profile ON pinned_items (user_id, profile_name, sort_order);

CREATE TABLE IF NOT EXISTS device_sessions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT UNIQUE NOT NULL,
  device_label TEXT NOT NULL DEFAULT 'Unknown device',
  device_type  TEXT NOT NULL DEFAULT 'car' CHECK (device_type IN ('car', 'phone', 'desktop')),
  expires_at   TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_device_sessions_user ON device_sessions (user_id);

CREATE TABLE IF NOT EXISTS qr_pairing_sessions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code             TEXT UNIQUE NOT NULL,
  poll_token_hash  TEXT UNIQUE NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'approved', 'claimed', 'rejected', 'expired')),
  approved_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  expires_at       TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_quota_usage (
  subject_key  TEXT NOT NULL,
  usage_date   DATE NOT NULL,
  search_count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (subject_key, usage_date)
);

CREATE TABLE IF NOT EXISTS processed_webhooks (
  event_id     TEXT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code    TEXT UNIQUE NOT NULL,
  user_id        UUID REFERENCES users(id) ON DELETE SET NULL,
  device_hash    TEXT NOT NULL DEFAULT '',
  category       TEXT NOT NULL CHECK (category IN ('video_error', 'tv_error', 'auth_sync', 'feature', 'other')),
  message        TEXT NOT NULL DEFAULT '',
  contact        TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  request_id     TEXT NOT NULL DEFAULT '',
  diagnostics    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created ON support_tickets (status, created_at DESC);

CREATE TABLE IF NOT EXISTS telemetry_events (
  id           BIGSERIAL PRIMARY KEY,
  event_type   TEXT NOT NULL CHECK (event_type IN ('usage', 'client_error', 'server_error')),
  event_name   TEXT NOT NULL,
  user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  device_hash  TEXT NOT NULL DEFAULT '',
  app_section  TEXT NOT NULL DEFAULT '',
  request_id   TEXT NOT NULL DEFAULT '',
  payload      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_telemetry_created ON telemetry_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_type_name ON telemetry_events (event_type, event_name, created_at DESC);
