import Link from "next/link";
import type { Metadata } from "next";
import { Mail, Pencil, Phone, Plus, Trash2, UserX } from "lucide-react";
import { requireContext, can, isAdmin, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { ROLE_LABELS, type Role } from "@/lib/domain";
import { Badge, Card, CardDescription, CardHeader, CardTitle, NativeSelect, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { EmptyState, PageHeader, UpgradeNotice } from "@/components/shared";
import { ActionButton } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { TechnicianFields } from "./technician-fields";
import { InviteDialog } from "./invite-dialog";
import { changeMemberRole, removeMember, revokeInvitation, saveTechnician } from "./actions";

export const metadata: Metadata = { title: "Tecnici" };

export default async function TechniciansPage() {
  const ctx = await requireContext();
  if (!can(ctx, "technicians")) return <UpgradeNotice feature="technicians" />;
  if (!isStaff(ctx)) return <EmptyState icon={UserX} title="Sezione riservata all'ufficio" />;
  const supabase = await createClient();
  const admin = isAdmin(ctx);
  const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);

  const [{ data: technicians }, { data: upcoming }, { data: completed }, { data: members }, { data: invites }] = await Promise.all([
    supabase.from("technicians").select("*").eq("organization_id", ctx.org.id).order("active", { ascending: false }).order("full_name"),
    supabase
      .from("appointments")
      .select("technician_id")
      .eq("organization_id", ctx.org.id)
      .in("status", ["confermato", "in_corso"])
      .gte("starts_at", new Date().toISOString())
      .not("technician_id", "is", null)
      .limit(10000),
    supabase
      .from("maintenance_records")
      .select("technician_id")
      .eq("organization_id", ctx.org.id)
      .eq("status", "completata")
      .gte("completed_on", yearAgo)
      .not("technician_id", "is", null)
      .limit(50000),
    supabase.from("organization_members").select("id, user_id, role, created_at").eq("organization_id", ctx.org.id).order("created_at"),
    admin
      ? supabase.from("organization_invitations").select("id, email, role, expires_at, accepted_at").eq("organization_id", ctx.org.id).is("accepted_at", null).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", (members ?? []).map((m) => m.user_id));
  const profileName = new Map((profiles ?? []).map((p) => [p.id as string, p.full_name as string | null]));
  const count = (rows:{ technician_id: string | null }[] | null, id: string) => (rows ?? []).filter((r) => r.technician_id === id).length;
  const defaultHours = ctx.settings.working_hours;
  const techByUser = new Map((technicians ?? []).filter((t) => t.user_id).map((t) => [t.user_id as string, t]));

  return (
    <>
      <PageHeader
        title="Tecnici"
        description="Anagrafica tecnici, orari, carico di lavoro e accessi del personale."
        actions={
          admin && (
            <>
              <FormDialog trigger={<><Plus /> Nuovo tecnico</>} triggerSize="default" title="Nuovo tecnico" description="Puoi aggiungere un tecnico anche senza account: potrai invitarlo in seguito." action={saveTechnician.bind(null, null)} wide>
                <TechnicianFields defaultHours={defaultHours} />
              </FormDialog>
              <InviteDialog allowTechnician />
            </>
          )
        }
      />
      <Card>
        {(technicians ?? []).length === 0 ? (
          <EmptyState icon={UserX} title="Nessun tecnico" description="Aggiungi i tecnici per assegnare manutenzioni e appuntamenti." />
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Tecnico</TH>
                <TH className="hidden md:table-cell">Contatti</TH>
                <TH className="text-right">Appuntamenti in programma</TH>
                <TH className="text-right">Manutenzioni (12 mesi)</TH>
                <TH className="hidden lg:table-cell">Accesso</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {(technicians ?? []).map((t) => (
                <TR key={t.id} className={t.active ? undefined : "opacity-60"}>
                  <TD>
                    <span className="flex items-center gap-2 font-medium">
                      <span className="size-2.5 rounded-sm" style={{ background: t.color }} />
                      {t.full_name}
                      {!t.active && <Badge>Non attivo</Badge>}
                    </span>
                    {t.availability_notes && <p className="mt-0.5 max-w-xs truncate text-xs text-muted-foreground">{t.availability_notes}</p>}
                  </TD>
                  <TD className="hidden text-muted-foreground md:table-cell">
                    {t.phone && (
                      <a href={`tel:${t.phone}`} className="flex items-center gap-1 hover:text-primary"><Phone className="size-3" /> {t.phone}</a>
                    )}
                    {t.email && (
                      <a href={`mailto:${t.email}`} className="flex items-center gap-1 hover:text-primary"><Mail className="size-3" /> {t.email}</a>
                    )}
                  </TD>
                  <TD className="tabular text-right">
                    <Link href={`/app/calendario?tecnico=${t.id}`} className="hover:text-primary">{count(upcoming, t.id)}</Link>
                  </TD>
                  <TD className="tabular text-right">{count(completed, t.id)}</TD>
                  <TD className="hidden lg:table-cell">{t.user_id ? <Badge tone="green">Con account</Badge> : <Badge>Senza account</Badge>}</TD>
                  <TD className="text-right">
                    {admin && (
                      <FormDialog trigger={<Pencil />} triggerVariant="ghost" triggerSize="icon-sm" title={`Modifica ${t.full_name}`} action={saveTechnician.bind(null, t.id)} wide>
                        <TechnicianFields t={t} defaultHours={defaultHours} />
                      </FormDialog>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Utenti e ruoli</CardTitle>
          <CardDescription>
            Titolare e amministratore gestiscono impostazioni e utenti; l&apos;ufficio gestisce l&apos;operatività; il tecnico vede solo i propri
            appuntamenti da smartphone.
          </CardDescription>
        </CardHeader>
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>Utente</TH>
              <TH>Ruolo</TH>
              <TH className="hidden sm:table-cell">Dal</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {(members ?? []).map((m) => {
              const name = profileName.get(m.user_id) ?? techByUser.get(m.user_id)?.full_name ?? "Utente";
              const self = m.user_id === ctx.userId;
              return (
                <TR key={m.id}>
                  <TD>
                    {name} {self && <span className="text-xs text-muted-foreground">(tu)</span>}
                  </TD>
                  <TD>
                    {admin && !self && (m.role !== "owner" || ctx.role === "owner") ? (
                      <FormDialog trigger={ROLE_LABELS[m.role as Role]} triggerVariant="outline" title={`Ruolo di ${name}`} action={changeMemberRole.bind(null, m.id)}>
                        <NativeSelect name="role" defaultValue={m.role} aria-label="Ruolo">
                          {(["owner", "admin", "office", "technician"] as Role[])
                            .filter((r) => r !== "owner" || ctx.role === "owner")
                            .map((r) => (
                              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                            ))}
                        </NativeSelect>
                      </FormDialog>
                    ) : (
                      <Badge tone="blue">{ROLE_LABELS[m.role as Role]}</Badge>
                    )}
                  </TD>
                  <TD className="tabular hidden sm:table-cell">{formatDate(m.created_at)}</TD>
                  <TD className="text-right">
                    {admin && !self && (m.role !== "owner" || ctx.role === "owner") && (
                      <ActionButton variant="ghost" size="icon-sm" aria-label="Rimuovi" action={removeMember.bind(null, m.id)} confirm={`Rimuovere ${name} dall'azienda?`}>
                        <Trash2 />
                      </ActionButton>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        {(invites ?? []).length > 0 && (
          <div className="border-t">
            <p className="px-5 pb-1 pt-3 text-[13px] font-medium text-muted-foreground">Inviti in attesa</p>
            <ul className="divide-y">
              {(invites ?? []).map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                  <span className="flex-1">{i.email}</span>
                  <Badge>{ROLE_LABELS[i.role as Role]}</Badge>
                  <span className="text-xs text-muted-foreground">{new Date(i.expires_at) < new Date() ? "Scaduto" : `Scade il ${formatDate(i.expires_at)}`}</span>
                  <ActionButton variant="ghost" size="sm" action={revokeInvitation.bind(null, i.id)}>Revoca</ActionButton>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      {!admin && <p className="mt-3 text-xs text-muted-foreground">Solo titolari e amministratori possono modificare tecnici e utenti.</p>}
    </>
  );
}
