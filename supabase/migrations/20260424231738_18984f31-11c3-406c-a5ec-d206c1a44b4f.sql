-- Add polling mode fields to evolution_instances
ALTER TABLE public.evolution_instances
  ADD COLUMN IF NOT EXISTS poll_interval_sec integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS last_polled_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_message_timestamp timestamptz,
  ADD COLUMN IF NOT EXISTS qr_code text,
  ADD COLUMN IF NOT EXISTS qr_updated_at timestamptz;

-- Drop webhook_token (no longer needed) but keep for backward compat, just no UI
-- We keep the column to avoid breaking older rows, but it's unused now.

CREATE INDEX IF NOT EXISTS idx_evolution_instances_polling
  ON public.evolution_instances (last_polled_at NULLS FIRST)
  WHERE status <> 'disconnected' OR last_polled_at IS NULL;

-- Enable required extensions for cron polling
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;