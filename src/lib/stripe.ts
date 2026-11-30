import "server-only";
import Stripe from "stripe";

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY non configurata");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY, { appInfo: { name: "ServiceDue" } });
  return client;
}

/** Period end lives on the subscription (older API versions) or on its items (2025+ API versions). */
export function periodEnd(sub: Stripe.Subscription): string | null {
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const fromItem = (sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined)?.current_period_end;
  const ts = legacy ?? fromItem;
  return ts ? new Date(ts * 1000).toISOString() : null;
}
