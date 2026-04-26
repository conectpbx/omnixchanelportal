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

function matchRule(msg: any, rule: any): boolean {
  if (rule.instance_id && rule.instance_id !== msg.instance_id) return false;
  if (rule.group_jids?.length && !rule.group_jids.includes(msg.remote_jid)) return false;

  const conditions = Array.isArray(rule.conditions) ? rule.conditions : [];
  if (conditions.length > 0) return conditions.every((condition: any) => evaluateCondition(condition, msg));

  return matchKeywords(msg.body ?? "", rule);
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

function evaluateCondition(condition: any, msg: any): boolean {
  const fieldValue = resolveField(condition.field, msg);
  const expected = condition.value;
  const op = condition.operator ?? "equals";
  const left = fieldValue == null ? "" : String(fieldValue);
  const right = expected == null ? "" : String(expected);

  if (op === "equals") return left === right;
  if (op === "not_equals") return left !== right;
  if (op === "contains") return left.toLowerCase().includes(right.toLowerCase());
  if (op === "starts_with") return left.toLowerCase().startsWith(right.toLowerCase());
  if (op === "ends_with") return left.toLowerCase().endsWith(right.toLowerCase());
  if (op === "in") return Array.isArray(expected) && expected.map(String).includes(left);
  if (op === "regex") {
    try { return new RegExp(right, "i").test(left); } catch { return false; }
  }
  return false;
}

function resolveField(field: string, msg: any): unknown {
  const map: Record<string, unknown> = {
    group_id: msg.remote_jid,
    group_jid: msg.remote_jid,
    group_name: msg.group_name,
    message: msg.body,
    body: msg.body,
    sender: msg.sender_jid,
    sender_name: msg.sender_name,
    instance_id: msg.instance_id,
    message_type: msg.message_type,
    is_group: msg.is_group,
  };
  return map[field] ?? msg[field];
}

function normalizeActions(rule: any): RuleAction[] {
  const actions = Array.isArray(rule.actions) ? rule.actions : [];
  if (actions.length > 0) return actions;
  return [{ type: "create_ticket", integration: "zoho" }];
}

async function executeCreateTicket(supabase: any, msg: any, rule: any, action: RuleAction): Promise<string> {
  const subject = renderTemplate(action.subject ?? rule.ticket_subject_template, msg);
  const { data: ticketRow } = await supabase
    .from("zoho_tickets")
    .insert({
      organization_id: msg.organization_id,
      message_id: msg.id,
      rule_id: rule.id,
      subject,
      status: "pending",
    })
    .select("id")
    .single();

  try {
    const result = await createZohoTicket(supabase, msg.organization_id, {
      subject,
      description: buildDescription(msg),
      priority: action.priority ?? rule.ticket_priority ?? "Medium",
      departmentId: action.departmentId ?? rule.zoho_department_id,
      contactName: msg.sender_name || "WhatsApp",
      contactPhone: msg.sender_jid?.split("@")[0] ?? "",
    });

    await supabase.from("zoho_tickets").update({
      status: "created",
      zoho_ticket_id: result.id,
      zoho_ticket_number: result.ticketNumber,
    }).eq("id", ticketRow!.id);
    await supabase.from("ticket_events").insert({
      organization_id: msg.organization_id,
      ticket_id: ticketRow!.id,
      event_type: "created",
      actor_type: "rule_engine",
      message: `Ticket Zoho ${result.ticketNumber} criado`,
      metadata: { rule_id: rule.id, message_id: msg.id, result },
    });
    return ticketRow!.id;
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    await supabase.from("zoho_tickets").update({ status: "failed", error_message: errMsg }).eq("id", ticketRow!.id);
    await supabase.from("ticket_events").insert({
      organization_id: msg.organization_id,
      ticket_id: ticketRow!.id,
      event_type: "failed",
      actor_type: "rule_engine",
      message: errMsg,
      metadata: { rule_id: rule.id, message_id: msg.id },
    });
    throw e;
  }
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
