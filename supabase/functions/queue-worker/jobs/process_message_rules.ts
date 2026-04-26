import { logEvent } from "../../_shared/logger.ts";
import { createZohoTicket } from "./zoho_client.ts";

type RulePayload = { message_id: string; trigger?: string };
type RuleAction = { type: string; integration?: string; subject?: string; priority?: string; departmentId?: string | null };

export async function processMessageRules(supabase: any, payload: RulePayload) {
  const { message_id } = payload;
  if (!message_id) throw new Error("missing message_id");

  const { data: msg, error } = await supabase
    .from("evolution_messages")
    .select("*")
    .eq("id", message_id)
    .single();
  if (error || !msg) throw new Error("message not found");

  // Fetch active rules for this org
  const { data: rules } = await supabase
    .from("automation_rules")
    .select("*")
    .eq("organization_id", msg.organization_id)
    .eq("trigger_name", payload?.trigger ?? "message_received")
    .eq("is_active", true);

  if (!rules?.length) return;

  for (const rule of rules) {
    const matched = matchRule(msg, rule);
    if (!matched) {
      await supabase.from("rule_executions").insert({
        organization_id: msg.organization_id,
        rule_id: rule.id,
        message_id: msg.id,
        matched: false,
      });
      continue;
    }

    const actions = normalizeActions(rule);
    let lastTicketId: string | null = null;
    let lastError: string | null = null;

    for (const action of actions) {
      try {
        if (action.type === "create_ticket") {
          const ticketId = await executeCreateTicket(supabase, msg, rule, action);
          lastTicketId = ticketId;
        }
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        await logEvent(supabase, {
          organization_id: msg.organization_id,
          level: "error",
          source: "rule-engine",
          action: `${action.type}_failed`,
          message: lastError,
          metadata: { rule_id: rule.id, message_id: msg.id, action },
        });
        throw e;
      }
    }

    await supabase.from("rule_executions").insert({
      organization_id: msg.organization_id,
      rule_id: rule.id,
      message_id: msg.id,
      matched: true,
      ticket_id: lastTicketId,
      error_message: lastError,
    });

    if (rule.stop_on_match) break;
  }
}

function matchKeywords(body: string, rule: any): boolean {
  const text = rule.case_sensitive ? body : body.toLowerCase();
  const kws: string[] = (rule.keywords ?? []).map((k: string) =>
    rule.case_sensitive ? k : k.toLowerCase()
  );
  if (!kws.length) return false;

  if (rule.match_type === "regex") {
    try {
      const re = new RegExp(kws[0], rule.case_sensitive ? "" : "i");
      return re.test(body);
    } catch { return false; }
  }
  if (rule.match_type === "all_keywords") {
    return kws.every((k) => text.includes(k));
  }
  return kws.some((k) => text.includes(k));
}

function renderTemplate(tpl: string, msg: any): string {
  return tpl
    .replaceAll("{sender_name}", msg.sender_name || "Desconhecido")
    .replaceAll("{group_name}", msg.group_name || "")
    .replaceAll("{body}", (msg.body || "").slice(0, 80));
}

function buildDescription(msg: any): string {
  return [
    `Mensagem recebida via WhatsApp (Evolution API)`,
    `De: ${msg.sender_name || "Desconhecido"} (${msg.sender_jid ?? ""})`,
    msg.is_group ? `Grupo: ${msg.group_name ?? msg.remote_jid}` : `Conversa direta`,
    `Recebida em: ${msg.message_timestamp}`,
    ``,
    `Conteúdo:`,
    msg.body ?? "(sem texto)",
  ].join("\n");
}
