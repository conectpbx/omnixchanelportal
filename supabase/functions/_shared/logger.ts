import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export function serviceClient(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } }
  );
}

export type LogLevel = "info" | "warning" | "error" | "critical";

export async function logEvent(
  client: SupabaseClient,
  params: {
    organization_id?: string | null;
    user_id?: string | null;
    level?: LogLevel;
    source: string;
    action: string;
    message: string;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    await client.from("event_logs").insert({
      organization_id: params.organization_id ?? null,
      user_id: params.user_id ?? null,
      level: params.level ?? "info",
      source: params.source,
      action: params.action,
      message: params.message,
      metadata: params.metadata ?? {},
    });
  } catch (e) {
    console.error("logEvent failed", e);
  }
}
