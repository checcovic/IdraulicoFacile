"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { ADMIN_ROLES } from "@/lib/domain";
import { technicianSchema, uuid } from "@/lib/validation";
import { emailProvider } from "@/lib/channels";
import { escapeHtml } from "@/lib/reminders/templates";
import { appUrl } from "@/lib/utils";
import { PLANS } from "@/lib/plans";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

function parseWorkingHours(formData: FormData) {
  const out: Record<string, [string, string] | null> = {};
  for (const d of DAYS) {
    const on = formData.get(`wh_${d}_on`) === "on";
    const from = String(formData.get(`wh_${d}_from`) || "");
    const to = String(formData.get(`wh_${d}_to`) || "");
    out[d] = on && /^\d{2}:\d{2}$/.test(from) && /^\d{2}:\d{2}$/.test(to) && from < to ? [from, to] : null;
  }
  return out;
}

export async function saveTechnician(id: string | null, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES, feature: "technicians", write: true });
    const input = technicianSchema.parse(Object.fromEntries(formData.entries()));
    const row = { ...input, working_hours: parseWorkingHours(formData) };
    const supabase = await createClient();
    if (id) check(await supabase.from("technicians").update(row).eq("id", uuid.parse(id)).eq("organization_id", ctx.org.id));
    else check(await supabase.from("technicians").insert({ ...row, organization_id: ctx.org.id }));
    return { ok: true as const, message: id ? "Tecnico aggiornato" : "Tecnico aggiunto" };
  });
}

export async function inviteMember(formData: FormData): Promise<ActionResult<{ link: string }>> {
  return runAction(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES, write: true });
    const input = z
      .object({
        email: z.string().trim().toLowerCase().email("Email non valida"),
        role: z.enum(["admin", "office", "technician"]),
      })
      .parse(Object.fromEntries(formData.entries()));
    if (input.role === "technician" && !PLANS[ctx.plan!].features.includes("technicians")) {
      throw new ActionError("La gestione dei tecnici è disponibile dal piano Professional.");
    }
    const supabase = await createClient();
    const [{ count: members }, { count: pending }] = await Promise.all([
      supabase.from("organization_members").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id),
      supabase.from("organization_invitations").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).is("accepted_at", null).gt("expires_at", new Date().toISOString()),
    ]);
    const max = PLANS[ctx.plan!].maxUsers;
    if ((members ?? 0) + (pending ?? 0) >= max) throw new ActionError(`Il piano ${PLANS[ctx.plan!].name} consente al massimo ${max} utenti (inclusi gli inviti in attesa).`);

    const inv = check(
      await supabase
        .from("organization_invitations")
        .insert({ organization_id: ctx.org.id, email: input.email, role: input.role, invited_by: ctx.userId })
        .select("token")
        .single(),
    );
    const link = appUrl(`/invito/${inv.token}`);
    if (emailProvider.isConfigured()) {
      try {
        await emailProvider.send({
          to: input.email,
          subject: `Invito a collaborare con ${ctx.org.name} su ServiceDue`,
          text: `${ctx.fullName ?? ctx.email} ti ha invitato a unirti a ${ctx.org.name} su ServiceDue.\n\nAccetta l'invito: ${link}\n\nIl link scade tra 7 giorni.`,
          html: `<p>${escapeHtml(ctx.fullName ?? ctx.email)} ti ha invitato a unirti a <strong>${escapeHtml(ctx.org.name)}</strong> su ServiceDue.</p><p><a href="${escapeHtml(link)}">Accetta l'invito</a></p><p style="color:#6b7280;font-size:12px">Il link scade tra 7 giorni.</p>`,
          fromName: ctx.org.name,
          replyTo: ctx.email,
        });
        return { ok: true as const, data: { link }, message: `Invito inviato a ${input.email}` };
      } catch {
        return { ok: true as const, data: { link }, message: "Invito creato, ma l'email non è stata inviata: condividi il link manualmente." };
      }
    }
    return { ok: true as const, data: { link }, message: "Invito creato. Email non configurata: condividi il link manualmente." };
  });
}

export async function revokeInvitation(id: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: ADMIN_ROLES });
    const supabase = await createClient();
    check(await supabase.from("organization_invitations").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Invito revocato" };
  });
}

export async function changeMemberRole(memberId: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const role = z.enum(["owner", "admin", "office", "technician"]).parse(formData.get("role"));
    if (role === "owner" && ctx.role !== "owner") throw new ActionError("Solo un titolare può nominare altri titolari.");
    const supabase = await createClient();
    const member = check(await supabase.from("organization_members").update({ role }).eq("id", uuid.parse(memberId)).eq("organization_id", ctx.org.id).select("user_id").single());
    if (role === "technician") {
      const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", member.user_id).maybeSingle();
      await supabase
        .from("technicians")
        .upsert({ organization_id: ctx.org.id, user_id: member.user_id, full_name: profile?.full_name || "Tecnico" }, { onConflict: "organization_id,user_id", ignoreDuplicates: true });
    }
    return { ok: true as const, message: "Ruolo aggiornato" };
  });
}

export async function removeMember(memberId: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const supabase = await createClient();
    const m = check(await supabase.from("organization_members").select("user_id, role").eq("id", uuid.parse(memberId)).eq("organization_id", ctx.org.id).single());
    if (m.user_id === ctx.userId) throw new ActionError("Non puoi rimuovere te stesso.");
    if (m.role === "owner" && ctx.role !== "owner") throw new ActionError("Solo un titolare può rimuovere un titolare.");
    check(await supabase.from("organization_members").delete().eq("id", memberId));
    // Keep the technician record (history) but unlink and deactivate it.
    await supabase.from("technicians").update({ user_id: null, active: false }).eq("organization_id", ctx.org.id).eq("user_id", m.user_id);
    return { ok: true as const, message: "Utente rimosso" };
  });
}
