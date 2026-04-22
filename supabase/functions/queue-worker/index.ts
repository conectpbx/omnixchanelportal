// Queue worker — processes pending jobs from job_queue.
// Triggered by pg_cron every minute, or manually via HTTP.
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { serviceClient, logEvent } from "../_shared/logger.ts";
import { processMessageRules } from "./jobs/process_message_rules.ts";

const HANDLERS: Record<string, (supabase: any, payload: any) => Promise<void>> = {
  process_message_rules: processMessageRules,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = serviceClient();
  const BATCH = 20;

  // Claim pending jobs atomically
  const { data: jobs, error } = await supabase
    .from("job_queue")
    .select("id, job_type, payload, attempts, max_attempts, organization_id")
    .eq("status", "pending")
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(BATCH);

  if (error) return jsonResponse({ error: error.message }, 500);
  if (!jobs?.length) return jsonResponse({ processed: 0 });

  const ids = jobs.map((j: any) => j.id);
  await supabase
    .from("job_queue")
    .update({ status: "processing", started_at: new Date().toISOString() })
    .in("id", ids);

  let ok = 0, fail = 0;
  for (const job of jobs) {
    const handler = HANDLERS[job.job_type];
    try {
      if (!handler) throw new Error(`unknown job_type: ${job.job_type}`);
      await handler(supabase, job.payload);
      await supabase.from("job_queue")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", job.id);
      ok++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const attempts = (job.attempts ?? 0) + 1;
      const failed = attempts >= job.max_attempts;
      await supabase.from("job_queue")
        .update({
          status: failed ? "failed" : "pending",
          attempts,
          error_message: msg,
          scheduled_at: failed ? undefined : new Date(Date.now() + 60_000 * attempts).toISOString(),
        })
        .eq("id", job.id);
      await logEvent(supabase, {
        organization_id: job.organization_id,
        level: failed ? "error" : "warning",
        source: "queue-worker",
        action: `${job.job_type}_failed`,
        message: msg,
        metadata: { job_id: job.id, attempts },
      });
      fail++;
    }
  }

  return jsonResponse({ processed: jobs.length, ok, fail });
});
