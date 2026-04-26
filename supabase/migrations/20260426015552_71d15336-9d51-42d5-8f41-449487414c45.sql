drop policy if exists "admins write" on public.evolution_instances;

create policy "operators manage evolution instances"
on public.evolution_instances
for all
to authenticated
using (
  public.has_role(auth.uid(), organization_id, 'owner'::public.app_role)
  or public.has_role(auth.uid(), organization_id, 'admin'::public.app_role)
  or public.has_role(auth.uid(), organization_id, 'agent'::public.app_role)
)
with check (
  public.has_role(auth.uid(), organization_id, 'owner'::public.app_role)
  or public.has_role(auth.uid(), organization_id, 'admin'::public.app_role)
  or public.has_role(auth.uid(), organization_id, 'agent'::public.app_role)
);