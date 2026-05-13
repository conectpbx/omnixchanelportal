ALTER TABLE public.evolution_messages REPLICA IDENTITY FULL;
ALTER TABLE public.evolution_instances REPLICA IDENTITY FULL;
ALTER TABLE public.automation_rules REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.evolution_messages;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.evolution_instances;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.automation_rules;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;