ALTER TABLE public.evolution_messages REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.evolution_messages;