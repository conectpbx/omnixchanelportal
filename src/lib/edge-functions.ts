import { supabase } from "@/integrations/supabase/client";

type InvokeOptions = Parameters<typeof supabase.functions.invoke>[1];

const transientFragments = [
  "503",
  "temporarily unavailable",
  "service_degraded",
  "supabase_edge_runtime_service_degraded",
  "failed to fetch",
];

function isTransientEdgeError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const normalized = message.toLowerCase();
  return transientFragments.some((fragment) => normalized.includes(fragment));
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function invokeEdgeFunction<T = unknown>(
  name: string,
  options: InvokeOptions,
  retries = 2,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const { data, error } = await supabase.functions.invoke(name, options);
    if (!error) return data as T;

    lastError = error;
    if (!isTransientEdgeError(error) || attempt === retries) break;
    await wait(650 * (attempt + 1));
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Serviço temporariamente indisponível. Tente novamente em alguns segundos.");
}