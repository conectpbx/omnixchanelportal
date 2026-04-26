import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { logEvent, serviceClient } from "../_shared/logger.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return jsonResponse({ error: "unauthorized" }, 401);

  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );
  const { data: userRes, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userRes.user) return jsonResponse({ error: "unauthorized" }, 401);

  const admin = serviceClient();
  const { data: isSuperAdmin } = await admin.rpc("is_super_admin", { _user_id: userRes.user.id });
  if (!isSuperAdmin) return jsonResponse({ error: "forbidden" }, 403);

  let body: { email?: string; password?: string; full_name?: string };
  try { body = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = (body.password ?? "").trim();
  const fullName = (body.full_name ?? "").trim();

  if (!email || !email.includes("@") || email.length > 255) return jsonResponse({ error: "invalid_email" }, 400);
  if (password.length < 8 || password.length > 128) return jsonResponse({ error: "invalid_password" }, 400);
  if (!fullName || fullName.length > 120) return jsonResponse({ error: "invalid_full_name" }, 400);

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createErr) {
    return jsonResponse({ error: createErr.message }, 400);
  }

  await logEvent(admin, {
    user_id: userRes.user.id,
    source: "admin",
    action: "create_user",
    message: `Nova conta criada: ${email}`,
    metadata: { created_user_id: created.user.id, created_email: email },
  });

  return jsonResponse({ ok: true, user_id: created.user.id, email });
});
