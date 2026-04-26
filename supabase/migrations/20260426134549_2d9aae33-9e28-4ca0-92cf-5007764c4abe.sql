CREATE TABLE public.automation_workflows (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  source_of_truth TEXT NOT NULL DEFAULT 'both_synced',
  n8n_workflow_id TEXT,
  n8n_payload JSONB NOT NULL DEFAULT '{"nodes": [], "connections": {}}'::jsonb,
  flow_nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  flow_edges JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_synced_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE public.automation_workflow_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  workflow_id UUID REFERENCES public.automation_workflows(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'info',
  message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX idx_automation_workflows_org ON public.automation_workflows(organization_id);
CREATE INDEX idx_automation_workflows_n8n_id ON public.automation_workflows(n8n_workflow_id);
CREATE INDEX idx_automation_workflow_logs_org_created ON public.automation_workflow_logs(organization_id, created_at DESC);
CREATE INDEX idx_automation_workflow_logs_workflow ON public.automation_workflow_logs(workflow_id);

ALTER TABLE public.automation_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_workflow_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read automation workflows"
ON public.automation_workflows
FOR SELECT
TO authenticated
USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "operators manage automation workflows"
ON public.automation_workflows
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'agent'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'agent'::app_role)
);

CREATE POLICY "members read automation workflow logs"
ON public.automation_workflow_logs
FOR SELECT
TO authenticated
USING (public.is_org_member(auth.uid(), organization_id));

CREATE TRIGGER update_automation_workflows_updated_at
BEFORE UPDATE ON public.automation_workflows
FOR EACH ROW
EXECUTE FUNCTION public.tg_set_updated_at();