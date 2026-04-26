type InstanceRow = {
  id: string;
  organization_id: string;
  instance_name: string;
};

export type NormalizedMessage = {
  external_id: string;
  remote_jid: string;
  is_group: boolean;
  group_name: string | null;
  from_me: boolean;
  sender_jid: string | null;
  sender_name: string | null;
  message_type: string;
  body: string | null;
  message_timestamp: string;
  raw: Record<string, unknown>;
};

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" ? value as Record<string, any> : {};
}

function pickBody(message: any, root: any): string | null {
  return message?.conversation
    ?? message?.extendedTextMessage?.text
    ?? message?.imageMessage?.caption
    ?? message?.videoMessage?.caption
    ?? root?.body
    ?? root?.text
    ?? null;
}

export function normalizeEvolutionMessages(payload: unknown): NormalizedMessage[] {
  const root = asRecord(payload);
  const candidates = Array.isArray(root)
    ? root
    : Array.isArray(root?.data) ? root.data
    : Array.isArray(root?.messages) ? root.messages
    : Array.isArray(root?.messages?.records) ? root.messages.records
    : [root?.data ?? root];

  return candidates.map((item: unknown): NormalizedMessage => {
    const m = asRecord(item);
    const key = asRecord(m.key);
    const message = asRecord(m.message);
    const remoteJid = String(key.remoteJid ?? m.remoteJid ?? m.chatId ?? "");
    const isGroup = remoteJid.endsWith("@g.us");
    const tsRaw = m.messageTimestamp ?? key.messageTimestamp ?? root.messageTimestamp;
    const timestamp = tsRaw
      ? new Date(Number(tsRaw) > 9_999_999_999 ? Number(tsRaw) : Number(tsRaw) * 1000).toISOString()
      : new Date().toISOString();

    return {
      external_id: String(key.id ?? m.id ?? m.messageId ?? crypto.randomUUID()),
      remote_jid: remoteJid,
      is_group: isGroup,
      group_name: isGroup ? (m.groupName ?? m.group_name ?? root.groupName ?? null) : null,
      from_me: Boolean(key.fromMe ?? m.fromMe ?? false),
      sender_jid: key.participant ?? m.participant ?? m.senderJid ?? (isGroup ? null : remoteJid),
      sender_name: m.pushName ?? m.notifyName ?? m.senderName ?? root.senderName ?? null,
      message_type: String(m.messageType ?? m.type ?? "text"),
      body: pickBody(message, m),
      message_timestamp: timestamp,
      raw: m,
    };
  }).filter((m: NormalizedMessage) => m.remote_jid && m.external_id);
}

export async function persistNormalizedMessage(supabase: any, instance: InstanceRow, msg: NormalizedMessage) {
  const { data: inserted, error } = await supabase.from("evolution_messages").insert({
    organization_id: instance.organization_id,
    instance_id: instance.id,
    external_id: msg.external_id,
    remote_jid: msg.remote_jid,
    is_group: msg.is_group,
    group_name: msg.group_name,
    from_me: msg.from_me,
    sender_jid: msg.sender_jid,
    sender_name: msg.sender_name,
    message_type: msg.message_type,
    body: msg.body,
    raw: msg.raw,
    message_timestamp: msg.message_timestamp,
  }).select("id, organization_id, instance_id, remote_jid, is_group, body, from_me, message_timestamp").single();

  if (error) {
    if (error.code === "23505") return { inserted: false, message: null, duplicate: true };
    throw error;
  }

  let contactId: string | null = null;
  let groupId: string | null = null;

  if (msg.sender_jid) {
    const { data: contact } = await supabase.from("contacts").upsert({
      organization_id: instance.organization_id,
      instance_id: instance.id,
      jid: msg.sender_jid,
      display_name: msg.sender_name,
      phone: msg.sender_jid.split("@")[0],
      last_message_at: msg.message_timestamp,
      metadata: { source: "evolution" },
    }, { onConflict: "organization_id,instance_id,jid" }).select("id").single();
    contactId = contact?.id ?? null;
  }

  if (msg.is_group) {
    const { data: group } = await supabase.from("whatsapp_groups").upsert({
      organization_id: instance.organization_id,
      instance_id: instance.id,
      group_jid: msg.remote_jid,
      name: msg.group_name,
      last_message_at: msg.message_timestamp,
      metadata: { source: "evolution" },
    }, { onConflict: "organization_id,instance_id,group_jid" }).select("id").single();
    groupId = group?.id ?? null;
  }

  await supabase.from("conversation_sessions").upsert({
    organization_id: instance.organization_id,
    instance_id: instance.id,
    remote_jid: msg.remote_jid,
    contact_id: contactId,
    group_id: groupId,
    status: "open",
    last_message_id: inserted.id,
    last_message_at: msg.message_timestamp,
    metadata: { is_group: msg.is_group },
  }, { onConflict: "organization_id,instance_id,remote_jid" });

  return { inserted: true, message: inserted, duplicate: false };
}

export async function enqueueMessageRules(supabase: any, organizationId: string, messageId: string) {
  await supabase.from("job_queue").insert({
    organization_id: organizationId,
    job_type: "process_message_rules",
    payload: { message_id: messageId, trigger: "message_received" },
  });
}