"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { runAction, check, type ActionResult } from "@/lib/actions";
import { ActionError, ORG_COOKIE, getUser } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { appUrl, slugify } from "@/lib/utils";

const email = z.string().trim().toLowerCase().email("Email non valida").max(254);
const password = z
  .string()
  .min(10, "La password deve contenere almeno 10 caratteri")
  .max(128)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "La password deve contenere lettere e numeri");

function safeNext(next: FormDataEntryValue | null): string {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/app";
}

export async function signIn(formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => {
    const input = z.object({ email, password: z.string().min(1).max(128) }).parse({
      email: formData.get("email"),
      password: formData.get("password"),
    });
    const ip = await clientIp();
    if (!(await rateLimit("login", `${ip}|${input.email}`, 8, 300))) {
      throw new ActionError("Troppi tentativi. Riprova tra qualche minuto.");
    }
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword(input);
    if (error) {
      if (error.message.toLowerCase().includes("email not confirmed")) {
        throw new ActionError("Conferma il tuo indirizzo email: ti abbiamo inviato un link di verifica.");
      }
      throw new ActionError("Email o password non corretti.");
    }
  });
  if (!result.ok) return result;
  redirect(safeNext(formData.get("next")));
}

export async function signUp(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const input = z
      .object({
        full_name: z.string().trim().min(2, "Inserisci nome e cognome").max(120),
        email,
        password,
        terms: z.literal("on", { errorMap: () => ({ message: "Devi accettare i termini e l'informativa privacy" }) }),
      })
      .parse({
        full_name: formData.get("full_name"),
        email: formData.get("email"),
        password: formData.get("password"),
        terms: formData.get("terms"),
      });
    const ip = await clientIp();
    if (!(await rateLimit("signup", ip, 5, 3600))) {
      throw new ActionError("Troppe registrazioni da questa rete. Riprova più tardi.");
    }
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.full_name },
        emailRedirectTo: appUrl("/auth/callback?next=/onboarding"),
      },
    });
    if (error) throw new ActionError(error.message.includes("already") ? "Esiste già un account con questa email." : "Registrazione non riuscita.");
    if (data.session) redirect("/onboarding"); // email confirmation disabled in this project
    return { ok: true as const, message: "Ti abbiamo inviato un'email per confermare l'indirizzo." };
  });
}

export async function requestPasswordReset(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const input = z.object({ email }).parse({ email: formData.get("email") });
    const ip = await clientIp();
    if (!(await rateLimit("reset", `${ip}|${input.email}`, 3, 900))) {
      throw new ActionError("Troppe richieste. Riprova più tardi.");
    }
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(input.email, {
      redirectTo: appUrl("/auth/callback?next=/reimposta-password"),
    });
    // Same response whether or not the account exists (no user enumeration).
    return { ok: true as const, message: "Se l'indirizzo è registrato riceverai un'email con le istruzioni." };
  });
}

export async function resendConfirmation(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const input = z.object({ email }).parse({ email: formData.get("email") });
    const ip = await clientIp();
    if (!(await rateLimit("resend", `${ip}|${input.email}`, 3, 3600))) {
      throw new ActionError("Troppe richieste. Riprova più tardi.");
    }
    const supabase = await createClient();
    await supabase.auth.resend({
      type: "signup",
      email: input.email,
      options: { emailRedirectTo: appUrl("/auth/callback?next=/onboarding") },
    });
    // Same response whether or not the account exists (no user enumeration).
    return { ok: true as const, message: "Se l'account è in attesa di conferma, riceverai una nuova email." };
  });
}

export async function updatePassword(formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => {
    const input = z
      .object({ password, confirm: z.string() })
      .refine((v) => v.password === v.confirm, { message: "Le password non coincidono", path: ["confirm"] })
      .parse({ password: formData.get("password"), confirm: formData.get("confirm") });
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: input.password });
    if (error) throw new ActionError("Link scaduto o non valido. Richiedi un nuovo link.");
  });
  if (!result.ok) return result;
  redirect("/app");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const store = await cookies();
  store.delete(ORG_COOKIE);
  redirect("/login");
}

export async function createOrganization(formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => {
    const user = await getUser();
    if (!user) throw new ActionError("Sessione scaduta.");
    const name = z.string().trim().min(2, "Inserisci la ragione sociale").max(160).parse(formData.get("name"));
    const base = slugify(String(formData.get("slug") || name)) || "azienda";
    const supabase = await createClient();
    let orgId: string | null = null;
    for (let attempt = 0; attempt < 4 && !orgId; attempt++) {
      const slug = attempt === 0 ? base : `${base.slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
      const { data, error } = await supabase.rpc("create_organization", { p_name: name, p_slug: slug });
      if (error && error.message.includes("organizations_slug_key")) continue;
      if (error) throw error;
      orgId = data as string;
    }
    if (!orgId) throw new ActionError("Impossibile creare l'azienda, riprova.");
    const store = await cookies();
    store.set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });

    // Optional company details
    const details = {
      vat_number: String(formData.get("vat_number") || "").trim() || null,
      phone: String(formData.get("phone") || "").trim() || null,
      municipality: String(formData.get("municipality") || "").trim() || null,
    };
    check(await supabase.from("organizations").update(details).eq("id", orgId));
  });
  if (!result.ok) return result;
  redirect("/app");
}

export async function switchOrganization(orgId: string) {
  const user = await getUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", user.id)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (data) {
    const store = await cookies();
    store.set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  }
  redirect("/app");
}

export async function acceptInvitation(token: string): Promise<ActionResult> {
  const result = await runAction(async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("accept_invitation", { p_token: token });
    if (error) throw error;
    const store = await cookies();
    store.set(ORG_COOKIE, data as string, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  });
  if (!result.ok) return result;
  redirect("/app");
}
