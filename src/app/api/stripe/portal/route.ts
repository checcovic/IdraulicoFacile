import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { friendlyError } from "@/lib/actions";
import { ADMIN_ROLES } from "@/lib/domain";
import { isStripeConfigured, stripe } from "@/lib/stripe";
import { appUrl } from "@/lib/utils";

export const runtime = "nodejs";

export async function POST() {
  try {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    if (!isStripeConfigured() || !ctx.subscription?.stripe_customer_id) {
      return NextResponse.redirect(appUrl("/app/abbonamento?errore=" + encodeURIComponent("Nessun abbonamento Stripe collegato.")), 303);
    }
    const session = await stripe().billingPortal.sessions.create({
      customer: ctx.subscription.stripe_customer_id,
      return_url: appUrl("/app/abbonamento"),
      locale: "it",
    });
    return NextResponse.redirect(session.url, 303);
  } catch (e) {
    return NextResponse.redirect(appUrl("/app/abbonamento?errore=" + encodeURIComponent(friendlyError(e))), 303);
  }
}
