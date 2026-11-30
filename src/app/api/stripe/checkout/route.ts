import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth";
import { friendlyError } from "@/lib/actions";
import { ADMIN_ROLES } from "@/lib/domain";
import { PLANS, stripePriceId } from "@/lib/plans";
import { isStripeConfigured, stripe } from "@/lib/stripe";
import { appUrl } from "@/lib/utils";

export const runtime = "nodejs";

/** Starts a Stripe Checkout session for the selected plan. Form POST → 303 redirect to Stripe. */
export async function POST(request: NextRequest) {
  const back = (msg: string) => NextResponse.redirect(appUrl(`/app/abbonamento?errore=${encodeURIComponent(msg)}`), 303);
  try {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    if (!isStripeConfigured()) return back("Pagamenti non ancora configurati (Stripe).");
    const form = await request.formData();
    const { plan, interval } = z
      .object({ plan: z.enum(["starter", "professional", "business"]), interval: z.enum(["month", "year"]) })
      .parse({ plan: form.get("plan"), interval: form.get("interval") });
    const price = stripePriceId(plan, interval);
    if (!price) return back("Prezzo Stripe non configurato per questo piano.");

    // Server-side plan limit check before allowing a downgrade.
    const supabase = await createClient();
    const [{ count: systems }, { count: users }] = await Promise.all([
      supabase.from("systems").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).is("archived_at", null),
      supabase.from("organization_members").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id),
    ]);
    const def = PLANS[plan];
    if ((systems ?? 0) > def.maxSystems) return back(`Hai ${systems} impianti attivi: il piano ${def.name} ne consente ${def.maxSystems}.`);
    if ((users ?? 0) > def.maxUsers) return back(`Hai ${users} utenti: il piano ${def.name} ne consente ${def.maxUsers}.`);

    const sub = ctx.subscription;
    if (sub?.stripe_customer_id && (sub.status === "active" || sub.status === "past_due")) {
      // Existing subscribers change plan from the Customer Portal (handles proration).
      const portal = await stripe().billingPortal.sessions.create({ customer: sub.stripe_customer_id, return_url: appUrl("/app/abbonamento") });
      return NextResponse.redirect(portal.url, 303);
    }

    // Keep the remaining free trial when subscribing early (Stripe requires trial_end ≥ 48h ahead).
    const trialEnd = sub?.status === "trialing" && sub.trial_ends_at ? Math.floor(new Date(sub.trial_ends_at).getTime() / 1000) : null;
    const keepTrial = trialEnd && trialEnd - Date.now() / 1000 > 48 * 3600 ? trialEnd : undefined;

    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      client_reference_id: ctx.org.id,
      customer: sub?.stripe_customer_id ?? undefined,
      customer_email: sub?.stripe_customer_id ? undefined : ctx.email,
      metadata: { organization_id: ctx.org.id },
      subscription_data: { metadata: { organization_id: ctx.org.id }, trial_end: keepTrial },
      allow_promotion_codes: true,
      billing_address_collection: "required",
      tax_id_collection: { enabled: true },
      locale: "it",
      success_url: appUrl("/app/abbonamento?esito=ok"),
      cancel_url: appUrl("/app/abbonamento?esito=annullato"),
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    return back(friendlyError(e));
  }
}
