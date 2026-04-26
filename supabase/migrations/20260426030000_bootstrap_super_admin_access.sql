create or replace function public.ensure_super_admin_bootstrap(_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  has_any_admin boolean;
  is_now_admin boolean;
begin
  if _user_id is null then
    return false;
  end if;

  select exists(select 1 from public.platform_admins) into has_any_admin;

  if not has_any_admin then
    insert into public.platform_admins (user_id)
    values (_user_id)
    on conflict (user_id) do nothing;
  end if;

  select exists(select 1 from public.platform_admins where user_id = _user_id)
    into is_now_admin;

  return is_now_admin;
end;
$$;
