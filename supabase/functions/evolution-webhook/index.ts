import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient, logEvent } from "../_shared/logger.ts";
import { enqueueMessageRules, normalizeEvolutionMessages, persistNormalizedMessage } from "../_shared/message_pipeline.ts";

function instanceNameFromPayload(payload: any): string | null {
  return payload?.instance
    ?? payload?.instanceName
    ?? payload?.data?.instance
    ?? payload?.data?.instanceName
    ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const admin = serviceClient();
  const token = new URL(req.url).searchParams.get("token") ?? req.headers.get("x-webhook-token");
  if (!token) return jsonResponse({ error: "missing_webhook_token" }, 401);

  let payload: any;
  try { payload = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }

  const instanceName = instanceNameFromPayload(payload);
  let query = admin.from("evolution_instances")
    .select("id, organization_id, instance_name")
    .eq("webhook_token", token);
  if (instanceName) query = query.eq("instance_name", instanceName);

  const { data: instance, error } = await query.maybeSingle();
  if (error || !instance) return jsonResponse({ error: "tenant_not_found" }, 404);

  const messages = normalizeEvolutionMessages(payload);
  let inserted = 0;
  let queued = 0;

  for (const msg of messages) {
    const saved = await persistNormalizedMessage(admin, instance, msg);
    if (!saved.inserted || !saved.message) continue;
    inserted++;
    if (!saved.message.from_me && saved.message.body) {
      await enqueueMessageRules(admin, instance.organization_id, saved.message.id);
      queued++;
    }
  }

  await admin.from("evolution_instances").update({ last_seen_at: new Date().toISOString() }).eq("id", instance.id);
  await logEvent(admin, {
    organization_id: instance.organization_id,
    source: "evolution-webhook",
    action: "messages_received",
    message: `${inserted} mensagem(ns) normalizada(s), ${queued} job(s) enfileirado(s)`,
    metadata: { instance_id: instance.id, instance_name: instance.instance_name },
  });

  return jsonResponse({ ok: true, inserted, queued });
});