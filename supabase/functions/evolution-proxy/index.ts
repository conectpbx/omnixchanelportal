// Authenticated proxy: UI -> Evolution API.
// Hides instance API key from the browser; enforces org membership.
// Actions: connect (returns QR), state, logout, restart.
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient, logEvent } from "../_shared/logger.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

function normalizeInstanceStatus(raw: unknown) {
  const value = String(raw ?? "unknown").toLowerCase();
  if (["open", "connected", "online", "ready"].includes(value)) return "connected";
  if (["connecting", "qrcode", "qr", "pairing", "pairingcode", "created"].includes(value)) return "connecting";
  if (["error", "failed", "failure"].includes(value)) return "error";
  return "disconnected";
}

function getInstanceName(item: any) {
  const inst = item?.instance ?? item;
  return inst?.instanceName ?? inst?.instance_name ?? inst?.name ?? item?.name ?? null;
}

function getInstanceStatus(item: any) {
  const inst = item?.instance ?? item;
  return inst?.status ?? inst?.state ?? inst?.connectionStatus ?? item?.connectionStatus ?? "unknown";
}

function buildServerItem(item: any) {
  const inst = item?.instance ?? item;
  const rawStatus = getInstanceStatus(item);
  return {
    instance_name: getInstanceName(item),
    status: normalizeInstanceStatus(rawStatus),
    owner: inst?.owner ?? inst?.ownerJid ?? inst?.owner_jid ?? null,
    profile_name: inst?.profileName ?? inst?.profile_name ?? inst?.profile?.name ?? null,
    profile_picture_url: inst?.profilePictureUrl ?? inst?.profilePicUrl ?? inst?.profile_picture_url ?? null,
    integration: inst?.integration ?? null,
    server_url: inst?.serverUrl ?? inst?.server_url ?? null,
    raw: item,
  };
}

async function fetchServerInstances(baseUrl: string, headers: HeadersInit) {
  const r = await fetch(`${baseUrl}/instance/fetchInstances`, { headers });
  const data = await r.json().catch(() => ([]));
  if (!r.ok) throw new Error(`fetch_instances_failed_${r.status}`);
  const arr = Array.isArray(data) ? data : (Array.isArray(data?.instances) ? data.instances : []);
  return { data, arr };
}

async function syncLocalInstances(admin: ReturnType<typeof serviceClient>, organizationId: string, baseUrl: string, items: ReturnType<typeof buildServerItem>[]) {
  const validItems = items.filter((item) => item.instance_name);
  if (validItems.length === 0) return;

  const { data: localInstances, error } = await admin
    .from("evolution_instances")
    .select("id, instance_name")
    .eq("organization_id", organizationId)
    .eq("base_url", baseUrl);

  if (error) throw new Error(error.message);

  const localByName = new Map((localInstances ?? []).map((item: any) => [item.instance_name, item.id]));
  const now = new Date().toISOString();

  for (const item of validItems) {
    const id = localByName.get(item.instance_name);
    if (!id) continue;

    const patch: Record<string, unknown> = {
      status: item.status,
      last_seen_at: now,
      owner_jid: item.owner,
      profile_name: item.profile_name,
      profile_picture_url: item.profile_picture_url,
      integration: item.integration,
      server_url: item.server_url,
      evolution_raw: item.raw,
    };
    if (item.profile_name) patch.name = item.profile_name;
    if (item.status === "connected") { patch.qr_code = null; patch.qr_updated_at = null; }

    await admin.from("evolution_instances").update(patch).eq("id", id);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return jsonResponse({ error: "unauthorized" }, 401);

  // Validate the user via their JWT
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );
  const { data: userRes, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userRes.user) return jsonResponse({ error: "unauthorized" }, 401);

  let body: { instance_id?: string; action?: string; base_url?: string; api_key?: string; organization_id?: string };
  try { body = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }
  const { instance_id, action } = body;
  if (!action) return jsonResponse({ error: "missing_fields" }, 400);

  const admin = serviceClient();

  // Ad-hoc credentials path: lets the UI list instances on a server before
  // any instance is registered locally. Requires org membership.
  if (action === "fetchInstancesAdHoc") {
    const orgId = body.organization_id;
    const baseUrlIn = (body.base_url || "").trim();
    const apiKeyIn = (body.api_key || "").trim();
    if (!orgId || !baseUrlIn || !apiKeyIn) return jsonResponse({ error: "missing_fields" }, 400);
    const { data: isMember } = await admin.rpc("is_org_member", { _user_id: userRes.user.id, _org_id: orgId });
    if (!isMember) return jsonResponse({ error: "forbidden" }, 403);

    const baseUrl = baseUrlIn.replace(/\/+$/, "");
    const headers = { apikey: apiKeyIn, "Content-Type": "application/json" };
    try {
      const { data, arr } = await fetchServerInstances(baseUrl, headers);
      const items = arr.map(buildServerItem).filter((x: any) => x.instance_name);
      await syncLocalInstances(admin, orgId, baseUrl, items);
      return jsonResponse({ ok: true, items, raw: data });
    } catch (e) {
      return jsonResponse({ error: "upstream_failed", detail: (e as Error).message }, 502);
    }
  }

  if (!instance_id) return jsonResponse({ error: "missing_fields" }, 400);

  // Load instance + verify user is member of its org
  const { data: instance, error: instErr } = await admin
    .from("evolution_instances")
    .select("id, organization_id, instance_name, base_url, api_key")
    .eq("id", instance_id)
    .maybeSingle();

  if (instErr || !instance) return jsonResponse({ error: "not_found" }, 404);

  const { data: isMember } = await admin.rpc("is_org_member", {
    _user_id: userRes.user.id,
    _org_id: instance.organization_id,
  });
  if (!isMember) return jsonResponse({ error: "forbidden" }, 403);

  const baseUrl = instance.base_url.replace(/\/+$/, "");
  const headers = { apikey: instance.api_key, "Content-Type": "application/json" };

  try {
    if (action === "connect") {
      const r = await fetch(`${baseUrl}/instance/connect/${encodeURIComponent(instance.instance_name)}`, { headers });
      const data = await r.json().catch(() => ({}));
      const qr = data?.base64 ?? data?.qrcode?.base64 ?? data?.code ?? null;
      if (qr) {
        await admin.from("evolution_instances")
          .update({ qr_code: qr, qr_updated_at: new Date().toISOString(), status: "connecting" })
          .eq("id", instance.id);
      }
      return jsonResponse({ ok: true, qr, raw: data });
    }

    if (action === "state") {
      const r = await fetch(`${baseUrl}/instance/connectionState/${encodeURIComponent(instance.instance_name)}`, { headers });
      const data = await r.json().catch(() => ({}));
      const state: string = data?.instance?.state ?? data?.state ?? "unknown";
      let mapped = normalizeInstanceStatus(state);
      let current: ReturnType<typeof buildServerItem> | null = null;
      const listed = await fetchServerInstances(baseUrl, headers).catch(() => null);
      const currentRaw = listed?.arr?.find((it: any) => getInstanceName(it) === instance.instance_name);
      if (currentRaw) {
        current = buildServerItem(currentRaw);
        mapped = current.status;
      }
      const patch: Record<string, unknown> = { status: mapped, last_seen_at: new Date().toISOString() };
      if (current) {
        patch.owner_jid = current.owner;
        patch.profile_name = current.profile_name;
        patch.profile_picture_url = current.profile_picture_url;
        patch.integration = current.integration;
        patch.server_url = current.server_url;
        patch.evolution_raw = current.raw;
        if (current.profile_name) patch.name = current.profile_name;
      }
      if (mapped === "connected") { patch.qr_code = null; patch.qr_updated_at = null; }
      await admin.from("evolution_instances").update(patch).eq("id", instance.id);
      return jsonResponse({ ok: true, state: mapped, raw: current?.raw ?? data });
    }

    if (action === "logout") {
      const r = await fetch(`${baseUrl}/instance/logout/${encodeURIComponent(instance.instance_name)}`, {
        method: "DELETE", headers,
      });
      await admin.from("evolution_instances")
        .update({ status: "disconnected", qr_code: null, qr_updated_at: null })
        .eq("id", instance.id);
      return jsonResponse({ ok: true, status: r.status });
    }

    if (action === "restart") {
      const r = await fetch(`${baseUrl}/instance/restart/${encodeURIComponent(instance.instance_name)}`, {
        method: "POST", headers,
      });
      return jsonResponse({ ok: true, status: r.status });
    }

    if (action === "fetchInstances") {
      // Lists ALL instances on the Evolution API server (not just the ones we configured)
      // and mirrors matching local rows so the UI reflects Evolution's latest metadata.
      const { data, arr } = await fetchServerInstances(baseUrl, headers);
      const items = arr.map(buildServerItem).filter((x: any) => x.instance_name);
      await syncLocalInstances(admin, instance.organization_id, baseUrl, items);
      return jsonResponse({ ok: true, items, raw: data });
    }

    return jsonResponse({ error: "unknown_action" }, 400);
  } catch (e) {
    await logEvent(admin, {
      organization_id: instance.organization_id,
      level: "error",
      source: "evolution-proxy",
      action,
      message: (e as Error).message,
      metadata: { instance_id },
    });
    return jsonResponse({ error: "upstream_failed", detail: (e as Error).message }, 502);
  }
});
