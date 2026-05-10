import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

type EventType = "n8n_created" | "n8n_commented";

type Body = {
  organization_id?: string;
  event_type?: string;
  action?: string;
  ticket_id?: string | null;
  zoho_ticket_id?: string | null;
  zoho_ticket_number?: string | null;
  message?: string | null;
  metadata?: Record<string, unknown>;
};

const CREATED_ALIASES = new Set([
  "n8n_created", "created", "create", "ticket_created", "create_ticket",
  "ticket.create", "new_ticket", "novo_ticket", "criado",
]);
const COMMENTED_ALIASES = new Set([
  "n8n_commented", "commented", "comment", "add_comment", "ticket_commented",
  "ticket.comment", "comentado", "comentario", "comentário",
]);

function normalizeEventType(input?: string | null): EventType | null {
  if (!input) return null;
  const v = String(input).trim().toLowerCase();
  if (CREATED_ALIASES.has(v)) return "n8n_created";
  if (COMMENTED_ALIASES.has(v)) return "n8n_commented";
  // Loose contains-match as last resort
  if (v.includes("creat") || v.includes("criad")) return "n8n_created";
  if (v.includes("comment") || v.includes("coment")) return "n8n_commented";
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const expected = Deno.env.get("N8N_TICKET_EVENT_TOKEN");
  if (!expected) return jsonResponse({ error: "server_not_configured" }, 500);
  const provided = req.headers.get("x-n8n-token") ?? new URL(req.url).searchParams.get("token") ?? "";
  if (provided !== expected) return jsonResponse({ error: "forbidden" }, 403);

  let body: Body;
  try { body = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }

  const { organization_id } = body;
  if (!organization_id) return jsonResponse({ error: "missing_organization_id" }, 400);

  // Accept event_type, action, or message field as the event indicator
  const eventType =
    normalizeEventType(body.event_type) ??
    normalizeEventType(body.action) ??
    normalizeEventType(body.message);

  if (!eventType) {
    return jsonResponse({
      error: "invalid_event_type",
      hint: "Send event_type as 'n8n_created' or 'n8n_commented' (aliases like 'created'/'comment'/'add_comment' also accepted).",
      received: { event_type: body.event_type ?? null, action: body.action ?? null, message: body.message ?? null },
    }, 400);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Resolve internal ticket_id from zoho identifiers (number takes priority over id if both present)
  let ticketId: string | null = body.ticket_id ?? null;
  if (!ticketId && (body.zoho_ticket_id || body.zoho_ticket_number)) {
    let q = admin.from("zoho_tickets").select("id").eq("organization_id", organization_id);
    if (body.zoho_ticket_id) q = q.eq("zoho_ticket_id", body.zoho_ticket_id);
    if (body.zoho_ticket_number) q = q.eq("zoho_ticket_number", String(body.zoho_ticket_number));
    const { data } = await q.limit(1).maybeSingle();
    ticketId = data?.id ?? null;
  }

  const { error } = await admin.from("ticket_events").insert({
    organization_id,
    ticket_id: ticketId,
    event_type: eventType,
    actor_type: "n8n",
    message: body.message ?? (eventType === "n8n_created" ? "Ticket criado via workflow n8n" : "Comentário adicionado via workflow n8n"),
    metadata: {
      ...(body.metadata ?? {}),
      zoho_ticket_id: body.zoho_ticket_id ?? null,
      zoho_ticket_number: body.zoho_ticket_number ?? null,
      original_event_type: body.event_type ?? body.action ?? null,
    },
  });

  if (error) return jsonResponse({ error: error.message }, 500);
  return jsonResponse({ ok: true, event_type: eventType, ticket_id: ticketId });
});
