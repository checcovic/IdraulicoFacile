import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "unknown").trim();
}

/**
 * Fixed-window rate limit backed by Postgres (works across serverless instances).
 * Returns true when the call is allowed. Fails open only when the service role is not configured
 * (local development without Supabase admin key), and logs a warning.
 */
export async function rateLimit(scope: string, identifier: string, max: number, windowSeconds: number): Promise<boolean> {
  if (!isAdminConfigured()) {
    console.warn("[rate-limit] SUPABASE_SERVICE_ROLE_KEY missing: rate limiting disabled");
    return true;
  }
  const key = `${scope}:${createHash("sha256").update(identifier).digest("hex").slice(0, 32)}`;
  const { data, error } = await createAdminClient().rpc("check_rate_limit", {
    p_key: key,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("[rate-limit]", error.message);
    return true;
  }
  return data === true;
}
