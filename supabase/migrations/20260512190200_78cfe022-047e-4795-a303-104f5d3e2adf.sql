ALTER TABLE public.automation_workflow_logs REPLICA IDENTITY FULL;
ALTER TABLE public.automation_workflows REPLICA IDENTITY FULL;
ALTER TABLE public.ticket_events REPLICA IDENTITY FULL;
ALTER TABLE public.rule_executions REPLICA IDENTITY FULL;
ALTER TABLE public.zoho_tickets REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.automation_workflow_logs; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.automation_workflows; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.ticket_events; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.rule_executions; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.zoho_tickets; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;