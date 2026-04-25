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

  let body: { email?: string };
  try { body = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }

  const email = (body.email ?? "").trim().toLowerCase();
  if (!email || !email.includes("@") || email.length > 255) return jsonResponse({ error: "invalid_email" }, 400);

  const { data: profile, error: profileErr } = await admin
    .from("profiles")
    .select("id, email")
    .eq("email", email)
    .maybeSingle();
  if (profileErr) return jsonResponse({ error: "profile_lookup_failed" }, 500);
  if (!profile) return jsonResponse({ error: "user_not_found" }, 404);

  const { error: insertErr } = await admin
    .from("platform_admins")
    .insert({ user_id: profile.id });
  if (insertErr && insertErr.code !== "23505") return jsonResponse({ error: insertErr.message }, 400);

  await logEvent(admin, {
    user_id: userRes.user.id,
    source: "admin",
    action: "promote_super_admin",
    message: `Usuário promovido a super admin: ${profile.email}`,
    metadata: { promoted_user_id: profile.id },
  });

  return jsonResponse({ ok: true, user_id: profile.id, email: profile.email });
});