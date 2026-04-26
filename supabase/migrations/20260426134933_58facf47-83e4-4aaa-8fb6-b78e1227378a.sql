CREATE POLICY "operators create automation workflow logs"
ON public.automation_workflow_logs
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), organization_id, 'owner'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'admin'::app_role)
  OR public.has_role(auth.uid(), organization_id, 'agent'::app_role)
);