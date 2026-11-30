/** Subscription plans. Limits are ALSO enforced in the database (see enforce_system_limit). */
export type PlanTier = "starter" | "professional" | "business";
export type BillingInterval = "month" | "year";

export type Feature =
  | "customers"
  | "maintenance"
  | "calendar"
  | "email_reminders"
  | "circe_import"
  | "automated_reminders"
  | "technicians"
  | "reports"
  | "documents"
  | "advanced_reports"
  | "geographic"
  | "branding"
  | "priority_support";

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  maxSystems: number;
  maxUsers: number;
  features: Feature[];
  highlights: string[];
}

const STARTER_FEATURES: Feature[] = ["customers", "maintenance", "calendar", "email_reminders"];
const PRO_FEATURES: Feature[] = [
  ...STARTER_FEATURES,
  "circe_import",
  "automated_reminders",
  "technicians",
  "reports",
  "documents",
];
const BUSINESS_FEATURES: Feature[] = [...PRO_FEATURES, "advanced_reports", "geographic", "branding", "priority_support"];

export const PLANS: Record<PlanTier, PlanDefinition> = {
  starter: {
    tier: "starter",
    name: "Starter",
    monthlyPrice: 19,
    yearlyPrice: 190,
    maxSystems: 250,
    maxUsers: 1,
    features: STARTER_FEATURES,
    highlights: ["Fino a 250 impianti", "1 utente", "Gestione clienti", "Gestione manutenzioni", "Calendario", "Promemoria email"],
  },
  professional: {
    tier: "professional",
    name: "Professional",
    monthlyPrice: 39,
    yearlyPrice: 390,
    maxSystems: 1500,
    maxUsers: 5,
    features: PRO_FEATURES,
    highlights: [
      "Fino a 1.500 impianti",
      "5 utenti",
      "Importazione XML CIRCE",
      "Promemoria automatici",
      "Gestione tecnici",
      "Report",
      "Archivio documenti",
    ],
  },
  business: {
    tier: "business",
    name: "Business",
    monthlyPrice: 79,
    yearlyPrice: 790,
    maxSystems: 5000,
    maxUsers: 15,
    features: BUSINESS_FEATURES,
    highlights: [
      "Fino a 5.000 impianti",
      "15 utenti",
      "Report avanzati",
      "Organizzazione geografica",
      "Personalizzazione del marchio",
      "Assistenza prioritaria",
    ],
  },
};

export const TRIAL_DAYS = 14;

export const FEATURE_LABELS: Record<Feature, string> = {
  customers: "Gestione clienti",
  maintenance: "Gestione manutenzioni",
  calendar: "Calendario",
  email_reminders: "Promemoria email",
  circe_import: "Importazione XML CIRCE",
  automated_reminders: "Promemoria automatici",
  technicians: "Gestione tecnici",
  reports: "Report",
  documents: "Archivio documenti",
  advanced_reports: "Report avanzati",
  geographic: "Organizzazione geografica",
  branding: "Personalizzazione del marchio",
  priority_support: "Assistenza prioritaria",
};

export function minimumPlanFor(feature: Feature): PlanTier {
  if (PLANS.starter.features.includes(feature)) return "starter";
  if (PLANS.professional.features.includes(feature)) return "professional";
  return "business";
}

export interface SubscriptionState {
  plan: PlanTier;
  status: string;
  trial_ends_at: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  billing_interval?: string | null;
  stripe_customer_id?: string | null;
}

/** Mirrors public.org_active_plan(): returns the plan if writes are allowed, else null. */
export function activePlan(sub: SubscriptionState | null, now: Date = new Date()): PlanTier | null {
  if (!sub) return null;
  if (sub.status === "active" || sub.status === "past_due") return sub.plan;
  if (sub.status === "trialing") {
    if (!sub.trial_ends_at || new Date(sub.trial_ends_at) > now) return sub.plan;
  }
  return null;
}

export function hasFeature(sub: SubscriptionState | null, feature: Feature, now: Date = new Date()): boolean {
  const plan = activePlan(sub, now);
  return plan ? PLANS[plan].features.includes(feature) : false;
}

export function trialDaysLeft(sub: SubscriptionState | null, now: Date = new Date()): number | null {
  if (!sub || sub.status !== "trialing" || !sub.trial_ends_at) return null;
  return Math.max(0, Math.ceil((new Date(sub.trial_ends_at).getTime() - now.getTime()) / 86_400_000));
}

/** Stripe price ids from env, server-side only. */
export function stripePriceId(tier: PlanTier, interval: BillingInterval): string | undefined {
  const key = `STRIPE_PRICE_${tier.toUpperCase()}_${interval === "month" ? "MONTHLY" : "YEARLY"}`;
  return process.env[key] || undefined;
}

export function tierFromPriceId(priceId: string): { tier: PlanTier; interval: BillingInterval } | null {
  for (const tier of ["starter", "professional", "business"] as PlanTier[]) {
    for (const interval of ["month", "year"] as BillingInterval[]) {
      if (stripePriceId(tier, interval) === priceId) return { tier, interval };
    }
  }
  return null;
}
