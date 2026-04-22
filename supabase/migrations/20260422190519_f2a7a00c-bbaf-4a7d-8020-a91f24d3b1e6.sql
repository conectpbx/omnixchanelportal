
-- ============ ENUMS ============
create type public.app_role as enum ('super_admin', 'owner', 'admin', 'agent', 'viewer');
create type public.org_plan as enum ('trial', 'starter', 'pro', 'enterprise');

-- ============ ORGANIZATIONS (TENANTS) ============
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  plan org_plan not null default 'trial',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ PROFILES ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ MEMBERSHIP ============
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role app_role not null default 'agent',
  created_at timestamptz not null default now(),
  unique(organization_id, user_id)
);

-- Global super admin flag (separate table avoids privilege escalation)
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ============ SECURITY DEFINER FUNCTIONS ============
create or replace function public.is_super_admin(_user_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.platform_admins where user_id = _user_id)
$$;

create or replace function public.is_org_member(_user_id uuid, _org_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where user_id = _user_id and organization_id = _org_id
  ) or public.is_super_admin(_user_id)
$$;

create or replace function public.has_role(_user_id uuid, _org_id uuid, _role app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where user_id = _user_id and organization_id = _org_id and role = _role
  ) or public.is_super_admin(_user_id)
$$;

create or replace function public.user_org_ids(_user_id uuid)
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select organization_id from public.organization_members where user_id = _user_id
$$;

-- ============ TRIGGER: auto profile on signup ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ============ updated_at trigger ============
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

create trigger trg_orgs_updated before update on public.organizations
for each row execute function public.tg_set_updated_at();
create trigger trg_profiles_updated before update on public.profiles
for each row execute function public.tg_set_updated_at();

-- ============ RLS ============
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.platform_admins enable row level security;

-- organizations
create policy "Members can view their orgs" on public.organizations
for select to authenticated
using (public.is_org_member(auth.uid(), id));

create policy "Super admins manage organizations" on public.organizations
for all to authenticated
using (public.is_super_admin(auth.uid()))
with check (public.is_super_admin(auth.uid()));

create policy "Owners can update their org" on public.organizations
for update to authenticated
using (public.has_role(auth.uid(), id, 'owner'))
with check (public.has_role(auth.uid(), id, 'owner'));

-- profiles
create policy "Users view own profile" on public.profiles
for select to authenticated using (id = auth.uid());

create policy "Super admins view all profiles" on public.profiles
for select to authenticated using (public.is_super_admin(auth.uid()));

create policy "Users update own profile" on public.profiles
for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- organization_members
create policy "Members view their org members" on public.organization_members
for select to authenticated
using (public.is_org_member(auth.uid(), organization_id));

create policy "Owners/admins manage members" on public.organization_members
for all to authenticated
using (
  public.has_role(auth.uid(), organization_id, 'owner') or
  public.has_role(auth.uid(), organization_id, 'admin')
)
with check (
  public.has_role(auth.uid(), organization_id, 'owner') or
  public.has_role(auth.uid(), organization_id, 'admin')
);

-- platform_admins: only super admins manage
create policy "Super admins view platform admins" on public.platform_admins
for select to authenticated using (public.is_super_admin(auth.uid()));

create policy "Super admins manage platform admins" on public.platform_admins
for all to authenticated
using (public.is_super_admin(auth.uid()))
with check (public.is_super_admin(auth.uid()));

-- indexes
create index idx_org_members_user on public.organization_members(user_id);
create index idx_org_members_org on public.organization_members(organization_id);
