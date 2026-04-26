import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient } from "../_shared/logger.ts";

type Operation = "sync" | "execute" | "delete";

type RequestBody = {
  operation?: Operation;
  organization_id?: string;
  workflow_id?: string;
};

const roleAllowed = async (admin: any, userId: string, orgId: string) => {
  const checks = await Promise.all(["owner", "admin", "agent"].map((role) => admin.rpc("has_role", { _user_id: userId, _org_id: orgId, _role: role })));
  return checks.some(({ data }) => data === true);
};

const n8nRequest = async (path: string, init: RequestInit = {}) => {
  const baseUrl = Deno.env.get("N8N_BASE_URL")?.replace(/\/$/, "");
  const apiKey = Deno.env.get("N8N_API_KEY");
  if (!baseUrl) throw new Error("N8N_BASE_URL não configurada");
  if (!apiKey) throw new Error("N8N_API_KEY não configurada");

  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "X-N8N-API-KEY": apiKey,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`n8n API ${response.status}: ${text}`);
  return data;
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
  if (!operation || !["sync", "execute", "delete"].includes(operation)) return jsonResponse({ error: "invalid_operation" }, 400);
  if (!organizationId || !workflowId) return jsonResponse({ error: "missing_required_fields" }, 400);

  const admin = serviceClient();
  if (!(await roleAllowed(admin, userRes.user.id, organizationId))) return jsonResponse({ error: "forbidden" }, 403);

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
      const payload = { ...workflow.n8n_payload, name: workflow.name, active: workflow.is_active };
      result = workflow.n8n_workflow_id
        ? await n8nRequest(`/api/v1/workflows/${workflow.n8n_workflow_id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : await n8nRequest("/api/v1/workflows", { method: "POST", body: JSON.stringify(payload) });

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
