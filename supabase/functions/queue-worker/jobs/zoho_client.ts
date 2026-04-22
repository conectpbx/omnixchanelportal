// Zoho Desk API client with automatic token refresh.
// Tokens are stored per organization in zoho_integrations.

interface ZohoTicketInput {
  subject: string;
  description: string;
  priority: string;
  departmentId?: string | null;
  contactName: string;
  contactPhone: string;
}

const ZOHO_ACCOUNTS_BASE = (dc: string) => `https://accounts.zoho.${dc}`;
const ZOHO_DESK_BASE = (dc: string) => `https://desk.zoho.${dc}/api/v1`;

async function refreshAccessToken(supabase: any, integration: any): Promise<string> {
  const clientId = Deno.env.get("ZOHO_CLIENT_ID");
  const clientSecret = Deno.env.get("ZOHO_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("Zoho client credentials not configured");

  const body = new URLSearchParams({
    refresh_token: integration.refresh_token,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
  });

  const res = await fetch(`${ZOHO_ACCOUNTS_BASE(integration.data_center)}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(`Zoho token refresh failed: ${JSON.stringify(json)}`);
  }
  const expiresAt = new Date(Date.now() + (json.expires_in ?? 3600) * 1000).toISOString();
  await supabase.from("zoho_integrations").update({
    access_token: json.access_token,
    token_expires_at: expiresAt,
  }).eq("id", integration.id);
  return json.access_token;
}

async function getValidToken(supabase: any, integration: any): Promise<string> {
  const exp = integration.token_expires_at ? new Date(integration.token_expires_at).getTime() : 0;
  if (integration.access_token && exp > Date.now() + 60_000) return integration.access_token;
  return refreshAccessToken(supabase, integration);
}

export async function createZohoTicket(
  supabase: any,
  orgId: string,
  input: ZohoTicketInput
): Promise<{ id: string; ticketNumber: string }> {
  const { data: integration, error } = await supabase
    .from("zoho_integrations")
    .select("*")
    .eq("organization_id", orgId)
    .eq("is_active", true)
    .maybeSingle();
  if (error || !integration) throw new Error("Zoho integration not configured for this organization");

  const token = await getValidToken(supabase, integration);
  const departmentId = input.departmentId ?? integration.default_department_id;
  if (!departmentId) throw new Error("No Zoho department configured");

  const payload: Record<string, unknown> = {
    subject: input.subject,
    description: input.description,
    departmentId,
    priority: input.priority,
    channel: "Chat",
    contact: {
      lastName: input.contactName || "WhatsApp",
      phone: input.contactPhone || undefined,
    },
  };

  const res = await fetch(`${ZOHO_DESK_BASE(integration.data_center)}/tickets`, {
    method: "POST",
    headers: {
      "Authorization": `Zoho-oauthtoken ${token}`,
      "orgId": integration.org_id,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Zoho ticket creation failed [${res.status}]: ${JSON.stringify(json)}`);
  return { id: json.id, ticketNumber: json.ticketNumber };
}
