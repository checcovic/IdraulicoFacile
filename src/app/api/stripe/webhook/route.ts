import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { periodEnd, stripe } from "@/lib/stripe";
import { tierFromPriceId } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_MAP: Record<string, string> = {
  trialing: "trialing",
  active: "active",
  past_due: "past_due",
  canceled: "canceled",
  incomplete: "incomplete",
  incomplete_expired: "incomplete_expired",
  unpaid: "unpaid",
  paused: "paused",
};

/** Stripe webhook. The signature is verified against the raw body before anything is trusted. */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) return NextResponse.json({ error: "Webhook non configurato" }, { status: 400 });

  let event: Stripe.Event;
  try {
    const raw = await request.text();
    event = stripe().webhooks.constructEvent(raw, signature, secret);
  } catch {
    return NextResponse.json({ error: "Firma non valida" }, { status: 400 });
  }

  const admin = createAdminClient();
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const orgId = s.client_reference_id ?? s.metadata?.organization_id;
        if (orgId && s.customer) {
          await admin
            .from("subscriptions")
            .update({ stripe_customer_id: String(s.customer), stripe_subscription_id: s.subscription ? String(s.subscription) : null })
            .eq("organization_id", orgId);
        }
        if (s.subscription) await syncSubscription(admin, await stripe().subscriptions.retrieve(String(s.subscription)));
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await syncSubscription(admin, event.data.object as Stripe.Subscription);
        break;
      default:
        break; // other events are acknowledged and ignored
    }
  } catch (e) {
    console.error("[stripe/webhook]", event.type, e);
    return NextResponse.json({ error: "Errore di elaborazione" }, { status: 500 }); // Stripe will retry
  }
  return NextResponse.json({ received: true });
}

async function syncSubscription(admin: ReturnType<typeof createAdminClient>, sub: Stripe.Subscription) {
  // Prefer the organization in metadata; fall back to the stored customer id.
  let orgId = sub.metadata?.organization_id ?? null;
  if (!orgId) {
    const { data } = await admin.from("subscriptions").select("organization_id").eq("stripe_customer_id", String(sub.customer)).maybeSingle();
    orgId = data?.organization_id ?? null;
  }
  if (!orgId) {
    console.warn("[stripe/webhook] subscription without organization", sub.id);
    return;
  }
  const priceId = sub.items.data[0]?.price?.id ?? null;
  const tier = priceId ? tierFromPriceId(priceId) : null;
  const patch: Record<string, unknown> = {
    status: STATUS_MAP[sub.status] ?? "incomplete",
    stripe_customer_id: String(sub.customer),
    stripe_subscription_id: sub.id,
    stripe_price_id: priceId,
    current_period_end: periodEnd(sub),
    cancel_at_period_end: sub.cancel_at_period_end,
    trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
  };
  if (tier) {
    patch.plan = tier.tier;
    patch.billing_interval = tier.interval;
  }
  const { error } = await admin.from("subscriptions").update(patch).eq("organization_id", orgId);
  if (error) throw error;
}
