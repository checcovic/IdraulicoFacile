import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, Checkbox, Field, Input, Textarea } from "@/components/ui/primitives";
import { PROVINCES_HINT } from "@/lib/domain";

type Result = { ok: true; data?: unknown; message?: string } | { ok: false; error: string };

export interface CustomerDefaults {
  first_name?: string | null;
  last_name?: string | null;
  company_name?: string | null;
  tax_code?: string | null;
  vat_number?: string | null;
  phone?: string | null;
  mobile?: string | null;
  email?: string | null;
  pec?: string | null;
  address?: string | null;
  postal_code?: string | null;
  municipality?: string | null;
  province?: string | null;
  notes?: string | null;
  internal_notes?: string | null;
  pref_email?: boolean;
  pref_sms?: boolean;
  pref_whatsapp?: boolean;
  pref_phone?: boolean;
  service_comms_opt_out?: boolean;
}

export function CustomerForm({
  action,
  defaults = {},
  isNew,
  redirectTo,
}: {
  action: (fd: FormData) => Promise<Result>;
  defaults?: CustomerDefaults;
  isNew?: boolean;
  redirectTo?: string;
}) {
  const d = defaults;
  return (
    <ActionForm action={action} redirectTo={redirectTo} className="grid gap-4 lg:grid-cols-3">
      <div className="grid gap-4 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Anagrafica</CardTitle>
            <CardDescription>Per le aziende e i condomini compila la ragione sociale.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome" htmlFor="first_name">
              <Input id="first_name" name="first_name" defaultValue={d.first_name ?? ""} autoComplete="off" />
            </Field>
            <Field label="Cognome" htmlFor="last_name">
              <Input id="last_name" name="last_name" defaultValue={d.last_name ?? ""} autoComplete="off" />
            </Field>
            <Field label="Ragione sociale" htmlFor="company_name" className="sm:col-span-2">
              <Input id="company_name" name="company_name" defaultValue={d.company_name ?? ""} />
            </Field>
            <Field label="Codice fiscale" htmlFor="tax_code">
              <Input id="tax_code" name="tax_code" defaultValue={d.tax_code ?? ""} maxLength={16} className="uppercase" />
            </Field>
            <Field label="Partita IVA" htmlFor="vat_number">
              <Input id="vat_number" name="vat_number" defaultValue={d.vat_number ?? ""} maxLength={13} inputMode="numeric" />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Contatti e indirizzo</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Telefono" htmlFor="phone">
              <Input id="phone" name="phone" type="tel" defaultValue={d.phone ?? ""} />
            </Field>
            <Field label="Cellulare" htmlFor="mobile">
              <Input id="mobile" name="mobile" type="tel" defaultValue={d.mobile ?? ""} />
            </Field>
            <Field label="Email" htmlFor="email">
              <Input id="email" name="email" type="email" defaultValue={d.email ?? ""} />
            </Field>
            <Field label="PEC" htmlFor="pec">
              <Input id="pec" name="pec" type="email" defaultValue={d.pec ?? ""} />
            </Field>
            <Field label="Indirizzo" htmlFor="address" className="sm:col-span-2">
              <Input id="address" name="address" defaultValue={d.address ?? ""} placeholder="Via, numero civico" />
            </Field>
            <div className="grid grid-cols-[110px_1fr_90px] gap-3 sm:col-span-2">
              <Field label="CAP" htmlFor="postal_code">
                <Input id="postal_code" name="postal_code" defaultValue={d.postal_code ?? ""} inputMode="numeric" maxLength={5} />
              </Field>
              <Field label="Comune" htmlFor="municipality">
                <Input id="municipality" name="municipality" defaultValue={d.municipality ?? ""} />
              </Field>
              <Field label="Provincia" htmlFor="province">
                <Input id="province" name="province" defaultValue={d.province ?? ""} maxLength={2} className="uppercase" title={PROVINCES_HINT} />
              </Field>
            </div>
            {isNew && (
              <Checkbox name="create_property" defaultChecked label="Usa questo indirizzo come immobile in cui si trovano gli impianti" className="sm:col-span-2" />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Note</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field label="Note" htmlFor="notes" hint="Visibili a tutto il personale, inclusi i tecnici.">
              <Textarea id="notes" name="notes" defaultValue={d.notes ?? ""} />
            </Field>
            <Field label="Note interne" htmlFor="internal_notes" hint="Uso interno dell'ufficio.">
              <Textarea id="internal_notes" name="internal_notes" defaultValue={d.internal_notes ?? ""} />
            </Field>
          </CardContent>
        </Card>
      </div>
      <div className="grid content-start gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Preferenze di contatto</CardTitle>
            <CardDescription>Canali preferiti dal cliente.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Checkbox name="pref_email" defaultChecked={d.pref_email ?? true} label="Email" />
            <Checkbox name="pref_phone" defaultChecked={d.pref_phone ?? true} label="Telefono" />
            <Checkbox name="pref_sms" defaultChecked={d.pref_sms ?? false} label="SMS" />
            <Checkbox name="pref_whatsapp" defaultChecked={d.pref_whatsapp ?? false} label="WhatsApp" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Privacy e consensi</CardTitle>
            <CardDescription>
              I promemoria di manutenzione sono comunicazioni di servizio; il marketing richiede un consenso esplicito.
              {!isNew && " Le modifiche ai consensi si registrano dalla scheda cliente, per conservarne lo storico."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Checkbox name="service_comms_opt_out" defaultChecked={d.service_comms_opt_out ?? false} label="Il cliente non desidera ricevere promemoria di servizio" />
            {isNew && (
              <>
                <Checkbox name="privacy_ack" label="Il cliente ha ricevuto l'informativa privacy" />
                <Checkbox name="marketing_consent" label="Il cliente ha dato il consenso alle comunicazioni commerciali" />
              </>
            )}
          </CardContent>
        </Card>
        <SubmitButton className="w-full">{isNew ? "Crea cliente" : "Salva modifiche"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
