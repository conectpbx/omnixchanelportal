import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

type EventType = "n8n_created" | "n8n_commented";

type Body = {
  organization_id?: string;
  event_type?: EventType;
  ticket_id?: string | null;
  zoho_ticket_id?: string | null;
  zoho_ticket_number?: string | null;
  message?: string | null;
  metadata?: Record<string, unknown>;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  // Auth: shared token between n8n and Lovable
  const expected = Deno.env.get("N8N_TICKET_EVENT_TOKEN");
  if (!expected) return jsonResponse({ error: "server_not_configured" }, 500);
  const provided = req.headers.get("x-n8n-token") ?? new URL(req.url).searchParams.get("token") ?? "";
  if (provided !== expected) return jsonResponse({ error: "forbidden" }, 403);

  let body: Body;
  try { body = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }

  const { organization_id, event_type } = body;
  if (!organization_id || !event_type) return jsonResponse({ error: "missing_required_fields" }, 400);
  if (event_type !== "n8n_created" && event_type !== "n8n_commented") return jsonResponse({ error: "invalid_event_type" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Optional: resolve internal ticket_id from zoho identifiers
  let ticketId: string | null = body.ticket_id ?? null;
  if (!ticketId && (body.zoho_ticket_id || body.zoho_ticket_number)) {
    const q = admin.from("zoho_tickets").select("id").eq("organization_id", organization_id).limit(1);
    if (body.zoho_ticket_id) q.eq("zoho_ticket_id", body.zoho_ticket_id);
    else if (body.zoho_ticket_number) q.eq("zoho_ticket_number", body.zoho_ticket_number);
    const { data } = await q.maybeSingle();
    ticketId = data?.id ?? null;
  }

  const { error } = await admin.from("ticket_events").insert({
    organization_id,
    ticket_id: ticketId,
    event_type,
    actor_type: "n8n",
    message: body.message ?? (event_type === "n8n_created" ? "Ticket criado via workflow n8n" : "Comentário adicionado via workflow n8n"),
    metadata: { ...(body.metadata ?? {}), zoho_ticket_id: body.zoho_ticket_id ?? null, zoho_ticket_number: body.zoho_ticket_number ?? null },
  });

  if (error) return jsonResponse({ error: error.message }, 500);
  return jsonResponse({ ok: true });
});
