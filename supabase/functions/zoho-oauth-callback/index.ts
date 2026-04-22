// OAuth callback handler for Zoho Desk authorization flow.
// User starts the flow from the portal; Zoho redirects here with ?code=...&state=<orgId>:<dc>:<orgZohoId>
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient, logEvent } from "../_shared/logger.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  if (errorParam) return htmlMessage(`Erro do Zoho: ${errorParam}`, false);
  if (!code || !state) return htmlMessage("Parâmetros ausentes na callback.", false);

  const [orgId, dc, zohoOrgId] = state.split(":");
  if (!orgId || !dc || !zohoOrgId) return htmlMessage("State inválido.", false);

  const clientId = Deno.env.get("ZOHO_CLIENT_ID");
  const clientSecret = Deno.env.get("ZOHO_CLIENT_SECRET");
  if (!clientId || !clientSecret) return htmlMessage("Credenciais Zoho não configuradas no servidor.", false);

  const redirectUri = `${Deno.env.get("SUPABASE_URL")}/functions/v1/zoho-oauth-callback`;

  const tokenRes = await fetch(`https://accounts.zoho.${dc}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      code,
    }),
  });
  const tokens = await tokenRes.json();
  if (!tokenRes.ok || !tokens.refresh_token) {
    return htmlMessage(`Falha ao trocar token: ${JSON.stringify(tokens)}`, false);
  }

  const supabase = serviceClient();
  const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();

  await supabase.from("zoho_integrations").upsert({
    organization_id: orgId,
    data_center: dc,
    org_id: zohoOrgId,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_expires_at: expiresAt,
    is_active: true,
  }, { onConflict: "organization_id" });

  await logEvent(supabase, {
    organization_id: orgId,
    source: "zoho-oauth",
    action: "connected",
    message: "Integração Zoho Desk conectada com sucesso",
  });

  return htmlMessage("Integração Zoho Desk conectada! Você pode fechar esta janela.", true);
});

function htmlMessage(msg: string, success: boolean) {
  const color = success ? "#16a34a" : "#dc2626";
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><title>Zoho OAuth</title>
    <style>body{font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f8fafc}
    .card{background:white;padding:2rem 3rem;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.1);text-align:center;max-width:480px}
    h1{color:${color};margin:0 0 1rem}p{color:#475569;margin:0}</style></head>
    <body><div class="card"><h1>${success ? "✓ Sucesso" : "✗ Erro"}</h1><p>${msg}</p>
    <script>setTimeout(()=>window.close(),3000)</script></div></body></html>`,
    { status: 200, headers: { ...corsHeaders, "Content-Type": "text/html; charset=utf-8" } }
  );
}
