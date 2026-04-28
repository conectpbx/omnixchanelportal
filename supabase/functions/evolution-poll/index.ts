// Cron-triggered poller. For each connected instance, fetches new messages
// via Evolution API v2 (/chat/findMessages/{instance}) and persists them.
// Enqueues rule processing per inserted inbound message.
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient, logEvent } from "../_shared/logger.ts";
import { enqueueMessageRules, normalizeEvolutionMessages, persistNormalizedMessage } from "../_shared/message_pipeline.ts";

const POLL_BATCH = 25; // max instances per tick
const LOOKBACK_FALLBACK_MIN = 10;

type Instance = {
  id: string;
  organization_id: string;
  instance_name: string;
  base_url: string;
  api_key: string;
  poll_interval_sec: number;
  last_polled_at: string | null;
  last_message_timestamp: string | null;
};

function normalizeInstanceStatus(raw: unknown) {
  const value = String(raw ?? "unknown").toLowerCase();
  if (["open", "connected", "online", "ready"].includes(value)) return "connected";
  if (["connecting", "qrcode", "qr", "pairing", "pairingcode", "created"].includes(value)) return "connecting";
  return "disconnected";
}

async function getConnectionState(baseUrl: string, instanceName: string, headers: HeadersInit) {
  const sr = await fetch(`${baseUrl}/instance/connectionState/${encodeURIComponent(instanceName)}`, { headers });
  const sd = await sr.json().catch(() => ({}));
  let raw: string = sd?.instance?.state ?? sd?.state ?? "unknown";
  let mapped = normalizeInstanceStatus(raw);
  if (!sr.ok || mapped === "disconnected") {
    const fr = await fetch(`${baseUrl}/instance/fetchInstances`, { headers }).catch(() => null);
    const fd = await fr?.json().catch(() => ([]));
    const arr = Array.isArray(fd) ? fd : (Array.isArray(fd?.instances) ? fd.instances : []);
    const current = arr.find((it: any) => {
      const inst = it?.instance ?? it;
      const name = inst?.instanceName ?? inst?.instance_name ?? inst?.name ?? it?.name;
      return name === instanceName;
    });
    if (current) {
      const inst = current?.instance ?? current;
      raw = inst?.status ?? inst?.state ?? inst?.connectionStatus ?? current?.connectionStatus ?? raw;
      mapped = normalizeInstanceStatus(raw);
    }
  }
  return mapped;
}

async function pollInstance(admin: ReturnType<typeof serviceClient>, inst: Instance) {
  const baseUrl = inst.base_url.replace(/\/+$/, "");
  const headers = { apikey: inst.api_key, "Content-Type": "application/json" };

  // 1) Refresh connection state
  try {
    const mapped = await getConnectionState(baseUrl, inst.instance_name, headers);
    const patch: Record<string, unknown> = { status: mapped, last_seen_at: new Date().toISOString() };
    if (mapped === "connected") { patch.qr_code = null; patch.qr_updated_at = null; }
    await admin.from("evolution_instances").update(patch).eq("id", inst.id);
    if (mapped !== "connected") return { skipped: true };
  } catch (_) { /* keep going */ }

  // 2) Fetch messages since last cursor
  const sinceIso = inst.last_message_timestamp
    ?? new Date(Date.now() - LOOKBACK_FALLBACK_MIN * 60_000).toISOString();
  const sinceUnix = Math.floor(new Date(sinceIso).getTime() / 1000);

  // Evolution v2 - POST /chat/findMessages/{instance} with where filter
  const r = await fetch(`${baseUrl}/chat/findMessages/${encodeURIComponent(inst.instance_name)}`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      where: { messageTimestamp: { $gte: sinceUnix } },
      limit: 200,
    }),
  });
  if (!r.ok) {
    throw new Error(`evolution_findMessages_failed_${r.status}`);
  }
  const payload = await r.json();
  const list: any[] = Array.isArray(payload) ? payload : payload?.messages?.records ?? payload?.messages ?? payload?.data ?? [];

  let inserted = 0;
  let maxTs = sinceIso;

  for (const msg of normalizeEvolutionMessages(list)) {
    if (msg.message_timestamp > maxTs) maxTs = msg.message_timestamp;
    const saved = await persistNormalizedMessage(admin, inst, msg);
    if (saved.inserted && saved.message && !saved.message.from_me && saved.message.body) {
      await enqueueMessageRules(admin, inst.organization_id, saved.message.id);
      inserted++;
    }
  }

  await admin.from("evolution_instances")
    .update({ last_polled_at: new Date().toISOString(), last_message_timestamp: maxTs })
    .eq("id", inst.id);

  return { inserted, fetched: list.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const admin = serviceClient();
  const now = new Date();

  // Pick instances due for polling (last_polled_at older than poll_interval_sec)
  const { data: instances, error } = await admin
    .from("evolution_instances")
    .select("id, organization_id, instance_name, base_url, api_key, poll_interval_sec, last_polled_at, last_message_timestamp")
    .order("last_polled_at", { ascending: true, nullsFirst: true })
    .limit(POLL_BATCH);

  if (error) return jsonResponse({ error: error.message }, 500);

  const results: Record<string, unknown> = {};
  for (const inst of (instances ?? []) as Instance[]) {
    const due = !inst.last_polled_at ||
      (now.getTime() - new Date(inst.last_polled_at).getTime()) >= (inst.poll_interval_sec ?? 30) * 1000;
    if (!due) continue;
    try {
      results[inst.id] = await pollInstance(admin, inst);
    } catch (e) {
      results[inst.id] = { error: (e as Error).message };
      await logEvent(admin, {
        organization_id: inst.organization_id,
        level: "error",
        source: "evolution-poll",
        action: "poll_failed",
        message: (e as Error).message,
        metadata: { instance_id: inst.id },
      });
    }
  }

  return jsonResponse({ ok: true, results });
});
