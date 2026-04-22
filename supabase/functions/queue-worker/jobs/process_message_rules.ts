import { logEvent } from "../../_shared/logger.ts";
import { createZohoTicket } from "./zoho_client.ts";

export async function processMessageRules(supabase: any, payload: { message_id: string }) {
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
    .eq("is_active", true);

  if (!rules?.length) return;

  for (const rule of rules) {
    if (rule.instance_id && rule.instance_id !== msg.instance_id) continue;
    if (rule.group_jids?.length && !rule.group_jids.includes(msg.remote_jid)) continue;

    const matched = matchKeywords(msg.body ?? "", rule);
    if (!matched) {
      await supabase.from("rule_executions").insert({
        organization_id: msg.organization_id,
        rule_id: rule.id,
        message_id: msg.id,
        matched: false,
      });
      continue;
    }

    // Create ticket
    const subject = renderTemplate(rule.ticket_subject_template, msg);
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
        priority: rule.ticket_priority ?? "Medium",
        departmentId: rule.zoho_department_id,
        contactName: msg.sender_name || "WhatsApp",
        contactPhone: msg.sender_jid?.split("@")[0] ?? "",
      });

      await supabase.from("zoho_tickets").update({
        status: "created",
        zoho_ticket_id: result.id,
        zoho_ticket_number: result.ticketNumber,
      }).eq("id", ticketRow!.id);

      await supabase.from("rule_executions").insert({
        organization_id: msg.organization_id,
        rule_id: rule.id,
        message_id: msg.id,
        matched: true,
        ticket_id: ticketRow!.id,
      });

      await logEvent(supabase, {
        organization_id: msg.organization_id,
        source: "rule-engine",
        action: "ticket_created",
        message: `Rule "${rule.name}" matched → Zoho ticket ${result.ticketNumber}`,
        metadata: { rule_id: rule.id, message_id: msg.id, ticket: result },
      });
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      await supabase.from("zoho_tickets").update({
        status: "failed",
        error_message: errMsg,
      }).eq("id", ticketRow!.id);
      await supabase.from("rule_executions").insert({
        organization_id: msg.organization_id,
        rule_id: rule.id,
        message_id: msg.id,
        matched: true,
        ticket_id: ticketRow!.id,
        error_message: errMsg,
      });
      throw e;
    }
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
