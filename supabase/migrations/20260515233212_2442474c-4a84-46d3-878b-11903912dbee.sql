
CREATE TABLE public.n8n_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE,
  base_url text NOT NULL,
  api_key text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.n8n_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read n8n integration"
  ON public.n8n_integrations FOR SELECT TO authenticated
  USING (is_org_member(auth.uid(), organization_id));

CREATE POLICY "admins write n8n integration"
  ON public.n8n_integrations FOR ALL TO authenticated
  USING (has_role(auth.uid(), organization_id, 'owner'::app_role) OR has_role(auth.uid(), organization_id, 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), organization_id, 'owner'::app_role) OR has_role(auth.uid(), organization_id, 'admin'::app_role));

CREATE TRIGGER set_n8n_integrations_updated_at
  BEFORE UPDATE ON public.n8n_integrations
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
