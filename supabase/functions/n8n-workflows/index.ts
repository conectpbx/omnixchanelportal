import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient } from "../_shared/logger.ts";

type Operation = "sync" | "execute" | "delete" | "import" | "executions" | "execution_detail" | "ping";

type RequestBody = {
  operation?: Operation;
  organization_id?: string;
  workflow_id?: string;
  execution_id?: string;
  limit?: number;
};

type N8nCreds = { baseUrl: string; apiKey: string };

const roleAllowed = async (admin: any, userId: string, orgId: string, roles: string[]) => {
  const checks = await Promise.all(roles.map((role) => admin.rpc("has_role", { _user_id: userId, _org_id: orgId, _role: role })));
  return checks.some(({ data }) => data === true);
};

const isMember = async (admin: any, userId: string, orgId: string) => {
  const { data } = await admin.rpc("is_org_member", { _user_id: userId, _org_id: orgId });
  return data === true;
};

const loadOrgN8nCreds = async (admin: any, orgId: string): Promise<N8nCreds | null> => {
  const { data } = await admin
    .from("n8n_integrations")
    .select("base_url, api_key, is_active")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!data || !data.is_active || !data.base_url || !data.api_key) return null;
  return { baseUrl: String(data.base_url).replace(/\/$/, ""), apiKey: String(data.api_key) };
};

const buildN8nClient = (creds: N8nCreds) => {
  const n8nRequest = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${creds.baseUrl}${path}`, {
      ...init,
      headers: {
        "X-N8N-API-KEY": creds.apiKey,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) throw new Error(`n8n API ${response.status}: ${text}`);
    return data;
  };

  const updateN8nWorkflow = async (workflowId: string, payload: Record<string, unknown>) => {
    try {
      return await n8nRequest(`/api/v1/workflows/${workflowId}`, { method: "PUT", body: JSON.stringify(payload) });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro desconhecido";
      if (!message.includes("405")) throw error;
      return await n8nRequest(`/api/v1/workflows/${workflowId}`, { method: "PATCH", body: JSON.stringify(payload) });
    }
  };

  const setN8nWorkflowActive = async (workflowId: string, active: boolean) => {
    try {
      return await n8nRequest(`/api/v1/workflows/${workflowId}/${active ? "activate" : "deactivate"}`, { method: "POST" });
    } catch (error) {
      console.warn(`Não foi possível ${active ? "ativar" : "desativar"} workflow ${workflowId}:`, error);
      return null;
    }
  };

  return { n8nRequest, updateN8nWorkflow, setN8nWorkflowActive };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return jsonResponse({ error: "unauthorized" }, 401);

  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: userRes, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userRes.user) return jsonResponse({ error: "unauthorized" }, 401);

  let body: RequestBody;
  try { body = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }

  const operation = body.operation;
  const organizationId = body.organization_id;
  const workflowId = body.workflow_id;
  if (!operation || !["sync", "execute", "delete", "import", "executions", "execution_detail", "ping"].includes(operation)) return jsonResponse({ error: "invalid_operation" }, 400);
  if (!organizationId) return jsonResponse({ error: "missing_required_fields" }, 400);
  if (!["import", "executions", "execution_detail", "ping"].includes(operation) && !workflowId) return jsonResponse({ error: "missing_required_fields" }, 400);
  if (operation === "execution_detail" && !body.execution_id) return jsonResponse({ error: "missing_execution_id" }, 400);

  const admin = serviceClient();
  const isReadOnly = ["executions", "execution_detail", "ping"].includes(operation);
  const allowed = isReadOnly
    ? await isMember(admin, userRes.user.id, organizationId)
    : await roleAllowed(admin, userRes.user.id, organizationId, ["owner", "admin", "agent"]);
  if (!allowed) return jsonResponse({ error: "forbidden" }, 403);

  const creds = await loadOrgN8nCreds(admin, organizationId);
  if (!creds) return jsonResponse({ ok: false, error: "n8n_not_configured" }, 200);
  const { n8nRequest, updateN8nWorkflow, setN8nWorkflowActive } = buildN8nClient(creds);

  if (operation === "ping") {
    try {
      await n8nRequest("/api/v1/workflows?limit=1");
      return jsonResponse({ ok: true });
    } catch (error) {
      return jsonResponse({ error: error instanceof Error ? error.message : "Erro desconhecido" }, 502);
    }
  }

  const flowFromN8n = (n8nWorkflow: any) => ({
    nodes: (n8nWorkflow.nodes ?? []).map((node: any, index: number) => ({
      id: String(node.id ?? node.name ?? `n8n-${index}`),
      type: "default",
      position: { x: Number(node.position?.[0] ?? 80 + index * 260), y: Number(node.position?.[1] ?? 140) },
      data: { label: String(node.name ?? `Node ${index + 1}`), kind: node.type?.includes("if") ? "condition" : node.type?.includes("http") ? "webhook" : index === 0 ? "trigger" : "action", config: node.parameters ?? {} },
    })),
    edges: Object.entries(n8nWorkflow.connections ?? {}).flatMap(([source, value]: [string, any]) => (value?.main?.[0] ?? []).map((target: any, index: number) => ({ id: `${source}-${target.node}-${index}`, source: String(source), target: String(target.node) }))),
  });

  if (operation === "import") {
    try {
      const response = await n8nRequest("/api/v1/workflows");
      const workflows = Array.isArray(response) ? response : response.data ?? [];
      for (const item of workflows) {
        const n8nWorkflow = item.nodes ? item : await n8nRequest(`/api/v1/workflows/${item.id}`);
        const flow = flowFromN8n(n8nWorkflow);
        const record = { organization_id: organizationId, name: String(n8nWorkflow.name ?? item.name ?? "Workflow n8n"), description: "Importado do n8n", is_active: Boolean(n8nWorkflow.active ?? item.active), source_of_truth: "both_synced", n8n_workflow_id: String(n8nWorkflow.id ?? item.id), n8n_payload: { nodes: n8nWorkflow.nodes ?? [], connections: n8nWorkflow.connections ?? {}, settings: n8nWorkflow.settings ?? {}, staticData: n8nWorkflow.staticData ?? null }, flow_nodes: flow.nodes, flow_edges: flow.edges, last_synced_at: new Date().toISOString() };
        const { data: existing } = await admin.from("automation_workflows").select("id").eq("organization_id", organizationId).eq("n8n_workflow_id", record.n8n_workflow_id).maybeSingle();
        existing?.id ? await admin.from("automation_workflows").update(record).eq("id", existing.id) : await admin.from("automation_workflows").insert(record);
      }
      await admin.from("automation_workflow_logs").insert({ organization_id: organizationId, action: "import", status: "success", message: `${workflows.length} workflows importados do n8n`, metadata: { count: workflows.length } });
      return jsonResponse({ ok: true, imported: workflows.length });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro desconhecido";
      await admin.from("automation_workflow_logs").insert({ organization_id: organizationId, action: "import", status: "error", message, metadata: {} });
      return jsonResponse({ error: message }, 500);
    }
  }

  if (operation === "executions" || operation === "execution_detail") {
    try {
      if (operation === "execution_detail") {
        const detail = await n8nRequest(`/api/v1/executions/${body.execution_id}?includeData=true`);
        return jsonResponse({ ok: true, execution: detail });
      }
      const params = new URLSearchParams();
      params.set("limit", String(Math.min(Math.max(body.limit ?? 25, 1), 100)));
      if (workflowId) {
        const { data: wf } = await admin.from("automation_workflows").select("n8n_workflow_id").eq("id", workflowId).eq("organization_id", organizationId).maybeSingle();
        if (wf?.n8n_workflow_id) params.set("workflowId", String(wf.n8n_workflow_id));
      }
      const response = await n8nRequest(`/api/v1/executions?${params.toString()}`);
      const executions = Array.isArray(response) ? response : response.data ?? [];
      return jsonResponse({ ok: true, executions });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro desconhecido";
      return jsonResponse({ error: message }, 500);
    }
  }

  const { data: workflow, error: workflowErr } = await admin
    .from("automation_workflows")
    .select("*")
    .eq("id", workflowId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (workflowErr || !workflow) return jsonResponse({ error: "workflow_not_found" }, 404);

  try {
    let result: any = null;
    if (operation === "sync") {
      const currentPayload = workflow.n8n_payload ?? {};
      const payload = { ...currentPayload, name: workflow.name, nodes: currentPayload.nodes ?? [], connections: currentPayload.connections ?? {}, settings: currentPayload.settings ?? {} };
      result = workflow.n8n_workflow_id
        ? await updateN8nWorkflow(workflow.n8n_workflow_id, payload)
        : await n8nRequest("/api/v1/workflows", { method: "POST", body: JSON.stringify(payload) });

      const syncedWorkflowId = String(result.id ?? workflow.n8n_workflow_id);
      if (syncedWorkflowId) await setN8nWorkflowActive(syncedWorkflowId, workflow.is_active);

      await admin.from("automation_workflows").update({ n8n_workflow_id: String(result.id ?? workflow.n8n_workflow_id), last_synced_at: new Date().toISOString() }).eq("id", workflowId);
    }

    if (operation === "execute") {
      if (!workflow.n8n_workflow_id) return jsonResponse({ error: "workflow_not_synced" }, 400);
      result = await n8nRequest(`/api/v1/workflows/${workflow.n8n_workflow_id}/execute`, { method: "POST", body: JSON.stringify({}) });
    }

    if (operation === "delete") {
      if (workflow.n8n_workflow_id) result = await n8nRequest(`/api/v1/workflows/${workflow.n8n_workflow_id}`, { method: "DELETE" });
      await admin.from("automation_workflows").update({ n8n_workflow_id: null, last_synced_at: null }).eq("id", workflowId);
    }

    await admin.from("automation_workflow_logs").insert({ organization_id: organizationId, workflow_id: workflowId, action: operation, status: "success", message: `Operação ${operation} concluída no n8n`, metadata: { result } });
    return jsonResponse({ ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro desconhecido";
    await admin.from("automation_workflow_logs").insert({ organization_id: organizationId, workflow_id: workflowId, action: operation, status: "error", message, metadata: {} });
    return jsonResponse({ error: message }, 500);
  }
});
