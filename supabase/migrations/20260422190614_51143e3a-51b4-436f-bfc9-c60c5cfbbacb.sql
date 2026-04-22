
-- Fix search_path warning
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;

-- ============ EVOLUTION API ============
create type public.instance_status as enum ('disconnected', 'connecting', 'connected', 'error');

create table public.evolution_instances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  instance_name text not null,
  base_url text not null,
  api_key text not null,
  webhook_token text not null default replace(gen_random_uuid()::text, '-', ''),
  status instance_status not null default 'disconnected',
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organization_id, instance_name)
);

create table public.evolution_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  instance_id uuid not null references public.evolution_instances(id) on delete cascade,
  external_id text not null,
  remote_jid text not null,
  is_group boolean not null default false,
  group_name text,
  from_me boolean not null default false,
  sender_jid text,
  sender_name text,
  message_type text not null default 'text',
  body text,
  raw jsonb not null default '{}'::jsonb,
  message_timestamp timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(instance_id, external_id)
);
create index idx_msg_org on public.evolution_messages(organization_id, message_timestamp desc);
create index idx_msg_group on public.evolution_messages(organization_id, remote_jid) where is_group;

-- ============ ZOHO DESK ============
create table public.zoho_integrations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  data_center text not null default 'com',
  org_id text not null,
  default_department_id text,
  access_token text,
  refresh_token text not null,
  token_expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organization_id)
);

create type public.ticket_status as enum ('pending', 'created', 'failed');

create table public.zoho_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  message_id uuid references public.evolution_messages(id) on delete set null,
  rule_id uuid,
  zoho_ticket_id text,
  zoho_ticket_number text,
  subject text not null,
  status ticket_status not null default 'pending',
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_tickets_org on public.zoho_tickets(organization_id, created_at desc);

-- ============ AUTOMATION RULES ============
create type public.rule_match_type as enum ('any_keyword', 'all_keywords', 'regex');

create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  description text,
  is_active boolean not null default true,
  -- filters
  instance_id uuid references public.evolution_instances(id) on delete cascade,
  group_jids text[] not null default '{}',
  match_type rule_match_type not null default 'any_keyword',
  keywords text[] not null default '{}',
  case_sensitive boolean not null default false,
  -- action (zoho ticket)
  zoho_department_id text,
  ticket_subject_template text not null default 'Mensagem WhatsApp: {sender_name}',
  ticket_priority text not null default 'Medium',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_rules_org_active on public.automation_rules(organization_id) where is_active;

create table public.rule_executions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rule_id uuid not null references public.automation_rules(id) on delete cascade,
  message_id uuid references public.evolution_messages(id) on delete set null,
  matched boolean not null,
  ticket_id uuid references public.zoho_tickets(id) on delete set null,
  error_message text,
  executed_at timestamptz not null default now()
);
create index idx_rule_exec_org on public.rule_executions(organization_id, executed_at desc);

alter table public.zoho_tickets
  add constraint zoho_tickets_rule_fk
  foreign key (rule_id) references public.automation_rules(id) on delete set null;

-- ============ EVENT LOGS ============
create type public.event_level as enum ('info', 'warning', 'error', 'critical');

create table public.event_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  level event_level not null default 'info',
  source text not null,
  action text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_logs_org on public.event_logs(organization_id, created_at desc);
create index idx_logs_level on public.event_logs(level, created_at desc);

-- ============ JOB QUEUE (BullMQ replacement) ============
create type public.job_status as enum ('pending', 'processing', 'completed', 'failed');

create table public.job_queue (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  job_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status job_status not null default 'pending',
  attempts int not null default 0,
  max_attempts int not null default 3,
  scheduled_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);
create index idx_jobs_pending on public.job_queue(scheduled_at) where status = 'pending';

-- updated_at triggers
create trigger trg_inst_updated before update on public.evolution_instances for each row execute function public.tg_set_updated_at();
create trigger trg_zoho_updated before update on public.zoho_integrations for each row execute function public.tg_set_updated_at();
create trigger trg_tickets_updated before update on public.zoho_tickets for each row execute function public.tg_set_updated_at();
create trigger trg_rules_updated before update on public.automation_rules for each row execute function public.tg_set_updated_at();

-- ============ RLS ============
alter table public.evolution_instances enable row level security;
alter table public.evolution_messages enable row level security;
alter table public.zoho_integrations enable row level security;
alter table public.zoho_tickets enable row level security;
alter table public.automation_rules enable row level security;
alter table public.rule_executions enable row level security;
alter table public.event_logs enable row level security;
alter table public.job_queue enable row level security;

-- Generic policy pattern: members read; admins+ write
create policy "members read" on public.evolution_instances for select to authenticated
  using (public.is_org_member(auth.uid(), organization_id));
create policy "admins write" on public.evolution_instances for all to authenticated
  using (public.has_role(auth.uid(), organization_id, 'owner') or public.has_role(auth.uid(), organization_id, 'admin'))
  with check (public.has_role(auth.uid(), organization_id, 'owner') or public.has_role(auth.uid(), organization_id, 'admin'));

create policy "members read" on public.evolution_messages for select to authenticated
  using (public.is_org_member(auth.uid(), organization_id));

create policy "members read" on public.zoho_integrations for select to authenticated
  using (public.is_org_member(auth.uid(), organization_id));
create policy "admins write" on public.zoho_integrations for all to authenticated
  using (public.has_role(auth.uid(), organization_id, 'owner') or public.has_role(auth.uid(), organization_id, 'admin'))
  with check (public.has_role(auth.uid(), organization_id, 'owner') or public.has_role(auth.uid(), organization_id, 'admin'));

create policy "members read" on public.zoho_tickets for select to authenticated
  using (public.is_org_member(auth.uid(), organization_id));

create policy "members read" on public.automation_rules for select to authenticated
  using (public.is_org_member(auth.uid(), organization_id));
create policy "admins write" on public.automation_rules for all to authenticated
  using (public.has_role(auth.uid(), organization_id, 'owner') or public.has_role(auth.uid(), organization_id, 'admin'))
  with check (public.has_role(auth.uid(), organization_id, 'owner') or public.has_role(auth.uid(), organization_id, 'admin'));

create policy "members read" on public.rule_executions for select to authenticated
  using (public.is_org_member(auth.uid(), organization_id));

create policy "members read" on public.event_logs for select to authenticated
  using (organization_id is null and public.is_super_admin(auth.uid())
         or public.is_org_member(auth.uid(), organization_id));

create policy "super admin reads jobs" on public.job_queue for select to authenticated
  using (public.is_super_admin(auth.uid()) or (organization_id is not null and public.is_org_member(auth.uid(), organization_id)));
