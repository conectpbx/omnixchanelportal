-- Dynamic SaaS rule engine fields
ALTER TABLE public.automation_rules
  ADD COLUMN IF NOT EXISTS trigger_name text NOT NULL DEFAULT 'message_received',
  ADD COLUMN IF NOT EXISTS conditions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS actions jsonb NOT NULL DEFAULT '[{"type":"create_ticket","integration":"zoho"}]'::jsonb,
  ADD COLUMN IF NOT EXISTS stop_on_match boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_automation_rules_dynamic
  ON public.automation_rules (organization_id, trigger_name, is_active);
CREATE INDEX IF NOT EXISTS idx_automation_rules_conditions_gin
  ON public.automation_rules USING gin (conditions);
CREATE INDEX IF NOT EXISTS idx_automation_rules_actions_gin
  ON public.automation_rules USING gin (actions);

-- Ensure message upsert works reliably per WhatsApp instance
CREATE UNIQUE INDEX IF NOT EXISTS idx_evolution_messages_instance_external_unique
  ON public.evolution_messages (instance_id, external_id);
CREATE INDEX IF NOT EXISTS idx_evolution_messages_org_remote_ts
  ON public.evolution_messages (organization_id, remote_jid, message_timestamp DESC);

-- Contacts normalized from WhatsApp messages
CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  jid text NOT NULL,
  display_name text,
  phone text,
  last_message_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, instance_id, jid)
);

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "members read contacts" ON public.contacts;
CREATE POLICY "members read contacts"
ON public.contacts
FOR SELECT
TO authenticated
USING (public.is_org_member(auth.uid(), organization_id));

DROP POLICY IF EXISTS "admins manage contacts" ON public.contacts;
CREATE POLICY "admins manage contacts"
ON public.contacts
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
);

CREATE INDEX IF NOT EXISTS idx_contacts_org_last_message
  ON public.contacts (organization_id, last_message_at DESC);
CREATE TRIGGER set_contacts_updated_at
BEFORE UPDATE ON public.contacts
FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- WhatsApp groups normalized by tenant and channel
CREATE TABLE IF NOT EXISTS public.whatsapp_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  group_jid text NOT NULL,
  name text,
  last_message_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, instance_id, group_jid)
);

ALTER TABLE public.whatsapp_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "members read whatsapp groups" ON public.whatsapp_groups;
CREATE POLICY "members read whatsapp groups"
ON public.whatsapp_groups
FOR SELECT
TO authenticated
USING (public.is_org_member(auth.uid(), organization_id));

DROP POLICY IF EXISTS "admins manage whatsapp groups" ON public.whatsapp_groups;
CREATE POLICY "admins manage whatsapp groups"
ON public.whatsapp_groups
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_groups_org_last_message
  ON public.whatsapp_groups (organization_id, last_message_at DESC);
CREATE TRIGGER set_whatsapp_groups_updated_at
BEFORE UPDATE ON public.whatsapp_groups
FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Conversation/session state for middleware orchestration
CREATE TABLE IF NOT EXISTS public.conversation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  remote_jid text NOT NULL,
  contact_id uuid,
  group_id uuid,
  status text NOT NULL DEFAULT 'open',
  last_message_id uuid,
  last_message_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, instance_id, remote_jid)
);

ALTER TABLE public.conversation_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "members read conversation sessions" ON public.conversation_sessions;
CREATE POLICY "members read conversation sessions"
ON public.conversation_sessions
FOR SELECT
TO authenticated
USING (public.is_org_member(auth.uid(), organization_id));

DROP POLICY IF EXISTS "admins manage conversation sessions" ON public.conversation_sessions;
CREATE POLICY "admins manage conversation sessions"
ON public.conversation_sessions
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
);

CREATE INDEX IF NOT EXISTS idx_conversation_sessions_org_last_message
  ON public.conversation_sessions (organization_id, last_message_at DESC);
CREATE TRIGGER set_conversation_sessions_updated_at
BEFORE UPDATE ON public.conversation_sessions
FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Ticket timeline/events independent from external integration provider
CREATE TABLE IF NOT EXISTS public.ticket_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  ticket_id uuid,
  event_type text NOT NULL,
  actor_type text NOT NULL DEFAULT 'system',
  message text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ticket_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "members read ticket events" ON public.ticket_events;
CREATE POLICY "members read ticket events"
ON public.ticket_events
FOR SELECT
TO authenticated
USING (public.is_org_member(auth.uid(), organization_id));

CREATE INDEX IF NOT EXISTS idx_ticket_events_ticket_created
  ON public.ticket_events (ticket_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_events_org_created
  ON public.ticket_events (organization_id, created_at DESC);

-- Queue/reporting indexes for production processing
CREATE INDEX IF NOT EXISTS idx_job_queue_pending_due
  ON public.job_queue (status, scheduled_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_zoho_tickets_org_status_created
  ON public.zoho_tickets (organization_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rule_executions_org_executed
  ON public.rule_executions (organization_id, executed_at DESC);