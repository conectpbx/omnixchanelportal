-- Persist metadata returned by Evolution API so instance cards reflect server state.
ALTER TABLE public.evolution_instances
  ADD COLUMN IF NOT EXISTS owner_jid text,
  ADD COLUMN IF NOT EXISTS profile_name text,
  ADD COLUMN IF NOT EXISTS profile_picture_url text,
  ADD COLUMN IF NOT EXISTS integration text,
  ADD COLUMN IF NOT EXISTS server_url text,
  ADD COLUMN IF NOT EXISTS evolution_raw jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Ensure postgres_changes subscriptions receive updates for instance status/metadata.
ALTER TABLE public.evolution_instances REPLICA IDENTITY FULL;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.evolution_instances;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;
