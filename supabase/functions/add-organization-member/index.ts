import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { logEvent, serviceClient } from "../_shared/logger.ts";

const ALLOWED_ROLES = new Set(["owner", "admin", "agent", "viewer"]);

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

  let body: { organization_id?: string; email?: string; role?: string };
  try { body = await req.json(); } catch { return jsonResponse({ error: "invalid_json" }, 400); }

  const organizationId = body.organization_id;
  const email = (body.email ?? "").trim().toLowerCase();
  const role = body.role ?? "agent";
  if (!organizationId) return jsonResponse({ error: "missing_organization" }, 400);
  if (!email || !email.includes("@") || email.length > 255) return jsonResponse({ error: "invalid_email" }, 400);
  if (!ALLOWED_ROLES.has(role)) return jsonResponse({ error: "invalid_role" }, 400);

  const admin = serviceClient();
  const { data: isSuperAdmin } = await admin.rpc("is_super_admin", { _user_id: userRes.user.id });
  const { data: isOwner } = await admin.rpc("has_role", { _user_id: userRes.user.id, _org_id: organizationId, _role: "owner" });
  const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userRes.user.id, _org_id: organizationId, _role: "admin" });
  if (!isSuperAdmin && !isOwner && !isAdmin) return jsonResponse({ error: "forbidden" }, 403);

  let { data: profile, error: profileErr } = await admin
    .from("profiles")
    .select("id, email, full_name")
    .eq("email", email)
    .maybeSingle();
  if (profileErr) return jsonResponse({ error: "profile_lookup_failed" }, 500);

  if (!profile) {
    const { data: users, error: usersErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (usersErr) return jsonResponse({ error: "user_lookup_failed" }, 500);
    const user = users.users.find((u) => u.email?.toLowerCase() === email);
    if (!user?.email) return jsonResponse({ error: "user_not_found" }, 404);

    const fullName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : user.email;
    const { data: createdProfile, error: upsertErr } = await admin
      .from("profiles")
      .upsert({ id: user.id, email: user.email.toLowerCase(), full_name: fullName }, { onConflict: "id" })
      .select("id, email, full_name")
      .single();
    if (upsertErr) return jsonResponse({ error: "profile_create_failed" }, 500);
    profile = createdProfile;
  }

  const { data: existing } = await admin
    .from("organization_members")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("user_id", profile.id)
    .maybeSingle();

  const memberResult = existing
    ? await admin.from("organization_members").update({ role }).eq("id", existing.id).select("id, role, user_id").single()
    : await admin.from("organization_members").insert({ organization_id: organizationId, user_id: profile.id, role }).select("id, role, user_id").single();

  if (memberResult.error) return jsonResponse({ error: memberResult.error.message }, 400);

  await logEvent(admin, {
    user_id: userRes.user.id,
    organization_id: organizationId,
    source: "admin",
    action: existing ? "update_member_role" : "add_member",
    message: `Membro ${existing ? "atualizado" : "adicionado"}: ${profile.email}`,
    metadata: { member_user_id: profile.id, role },
  });

  return jsonResponse({ ok: true, member: memberResult.data, profile });
});