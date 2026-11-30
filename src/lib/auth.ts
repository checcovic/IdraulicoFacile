import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/domain";
import { ADMIN_ROLES, STAFF_ROLES } from "@/lib/domain";
import { activePlan, hasFeature, type Feature, type PlanTier, type SubscriptionState } from "@/lib/plans";

export const ORG_COOKIE = "sd_org";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  vat_number: string | null;
  tax_code: string | null;
  address: string | null;
  postal_code: string | null;
  municipality: string | null;
  province: string | null;
  phone: string | null;
  email: string | null;
  pec: string | null;
  logo_path: string | null;
  brand_color: string | null;
  booking_enabled: boolean;
}

export interface OrgSettings {
  organization_id: string;
  timezone: string;
  locale: "it" | "en";
  working_hours: Record<string, [string, string] | null>;
  default_maintenance_interval_months: number;
  interval_by_category: Record<string, number>;
  default_prices: Record<string, number>;
  due_soon_days: number;
  default_appointment_minutes: number;
  reminders_enabled: boolean;
  reminder_offsets: number[];
  email_enabled: boolean;
  whatsapp_enabled: boolean;
  sms_enabled: boolean;
  notification_prefs: Record<string, boolean>;
  retention_months_communications: number;
  retention_months_audit: number;
  booking_message: string | null;
}

export interface AppContext {
  userId: string;
  email: string;
  fullName: string | null;
  role: Role;
  org: Organization;
  settings: OrgSettings;
  subscription: SubscriptionState | null;
  plan: PlanTier | null; // null = read-only (trial expired / canceled)
  memberships: { organization_id: string; role: Role; name: string }[];
  technicianId: string | null;
}

export const getUser = cache(async () => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
});

/** Loads the signed-in user's active organization context, or null when not available. */
export const getContext = cache(async (): Promise<AppContext | null> => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await createClient();

  const { data: memberships } = await supabase
    .from("organization_members")
    .select("organization_id, role, organizations(name)")
    .eq("user_id", user.id)
    .order("created_at");
  if (!memberships || memberships.length === 0) return null;

  const cookieStore = await cookies();
  const wanted = cookieStore.get(ORG_COOKIE)?.value;
  const active = memberships.find((m) => m.organization_id === wanted) ?? memberships[0];
  const orgId = active.organization_id as string;

  const [{ data: org }, { data: settings }, { data: subscription }, { data: profile }, { data: tech }] = await Promise.all([
    supabase.from("organizations").select("*").eq("id", orgId).single(),
    supabase.from("organization_settings").select("*").eq("organization_id", orgId).single(),
    supabase
      .from("subscriptions")
      .select("plan, status, trial_ends_at, current_period_end, cancel_at_period_end, billing_interval, stripe_customer_id")
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("technicians").select("id").eq("organization_id", orgId).eq("user_id", user.id).maybeSingle(),
  ]);
  if (!org || !settings) return null;

  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? null,
    role: active.role as Role,
    org: org as Organization,
    settings: settings as OrgSettings,
    subscription: (subscription as SubscriptionState) ?? null,
    plan: activePlan((subscription as SubscriptionState) ?? null),
    memberships: memberships.map((m) => ({
      organization_id: m.organization_id as string,
      role: m.role as Role,
      // Supabase returns the joined row as an object for to-one relations.
      name: (m.organizations as unknown as { name: string } | null)?.name ?? "",
    })),
    technicianId: tech?.id ?? null,
  };
});

/** For pages: redirect to login / onboarding when context is missing. */
export async function requireContext(): Promise<AppContext> {
  const user = await getUser();
  if (!user) redirect("/login");
  const ctx = await getContext();
  if (!ctx) redirect("/onboarding");
  return ctx;
}

export function isStaff(ctx: AppContext) {
  return STAFF_ROLES.includes(ctx.role);
}
export function isAdmin(ctx: AppContext) {
  return ADMIN_ROLES.includes(ctx.role);
}
export function can(ctx: AppContext, feature: Feature) {
  return hasFeature(ctx.subscription, feature);
}

export class ActionError extends Error {}

/** For server actions: throws ActionError (converted to a friendly message) when not allowed. */
export async function authorize(options: {
  roles?: Role[];
  feature?: Feature;
  write?: boolean;
} = {}): Promise<AppContext> {
  const ctx = await getContext();
  if (!ctx) throw new ActionError("Sessione scaduta. Accedi di nuovo.");
  if (options.roles && !options.roles.includes(ctx.role)) {
    throw new ActionError("Non hai i permessi per questa operazione.");
  }
  if (options.write && !ctx.plan) {
    throw new ActionError("Il periodo di prova è terminato o l'abbonamento non è attivo. Attiva un piano per continuare.");
  }
  if (options.feature && !can(ctx, options.feature)) {
    throw new ActionError("Questa funzione non è inclusa nel tuo piano attuale.");
  }
  return ctx;
}
