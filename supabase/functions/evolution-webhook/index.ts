// Public webhook receiver for Evolution API.
// URL pattern: /functions/v1/evolution-webhook?token=<webhook_token>
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient, logEvent } from "../_shared/logger.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (!token) return jsonResponse({ error: "missing_token" }, 401);

  const supabase = serviceClient();

  // Locate instance by webhook token (multi-tenant routing)
  const { data: instance, error: instErr } = await supabase
    .from("evolution_instances")
    .select("id, organization_id, instance_name")
    .eq("webhook_token", token)
    .maybeSingle();

  if (instErr || !instance) {
    return jsonResponse({ error: "invalid_token" }, 401);
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  // Evolution sends events like { event: "messages.upsert", data: {...} }
  const event = payload?.event ?? "unknown";
  const data = payload?.data ?? payload;

  await supabase.from("evolution_instances")
    .update({ last_seen_at: new Date().toISOString(), status: "connected" })
    .eq("id", instance.id);

  if (event === "messages.upsert" || data?.key) {
    const key = data?.key ?? {};
    const remoteJid: string = key.remoteJid ?? data?.remoteJid ?? "";
    const isGroup = remoteJid.endsWith("@g.us");
    const externalId: string = key.id ?? data?.id ?? crypto.randomUUID();
    const fromMe: boolean = !!key.fromMe;
    const senderJid: string | null = key.participant ?? data?.participant ?? (isGroup ? null : remoteJid);
    const messageType: string = data?.messageType ?? "text";
    const body: string =
      data?.message?.conversation ??
      data?.message?.extendedTextMessage?.text ??
      data?.body ??
      "";
    const senderName: string = data?.pushName ?? data?.notifyName ?? "";
    const ts = data?.messageTimestamp
      ? new Date(Number(data.messageTimestamp) * 1000).toISOString()
      : new Date().toISOString();

    const { data: inserted, error: msgErr } = await supabase
      .from("evolution_messages")
      .upsert(
        {
          organization_id: instance.organization_id,
          instance_id: instance.id,
          external_id: externalId,
          remote_jid: remoteJid,
          is_group: isGroup,
          group_name: isGroup ? data?.groupName ?? null : null,
          from_me: fromMe,
          sender_jid: senderJid,
          sender_name: senderName,
          message_type: messageType,
          body,
          raw: data,
          message_timestamp: ts,
        },
        { onConflict: "instance_id,external_id" }
      )
      .select("id")
      .single();

    if (msgErr) {
      await logEvent(supabase, {
        organization_id: instance.organization_id,
        level: "error",
        source: "evolution-webhook",
        action: "message_insert_failed",
        message: msgErr.message,
        metadata: { externalId },
      });
      return jsonResponse({ error: "store_failed" }, 500);
    }

    // Enqueue rule processing (async)
    if (!fromMe && body) {
      await supabase.from("job_queue").insert({
        organization_id: instance.organization_id,
        job_type: "process_message_rules",
        payload: { message_id: inserted!.id },
      });
    }
  }

  return jsonResponse({ ok: true });
});
