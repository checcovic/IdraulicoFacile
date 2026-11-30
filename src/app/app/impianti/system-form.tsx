import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import { SYSTEM_CATEGORIES, SYSTEM_CATEGORY_LABELS } from "@/lib/domain";

type Result = { ok: true; data?: unknown; message?: string } | { ok: false; error: string };

export interface SystemDefaults {
  property_id?: string | null;
  category?: string;
  manufacturer?: string | null;
  model?: string | null;
  serial_number?: string | null;
  installation_date?: string | null;
  thermal_power_kw?: number | null;
  fuel_type?: string | null;
  refrigerant_type?: string | null;
  refrigerant_kg?: number | null;
  regional_code?: string | null;
  circe_code?: string | null;
  last_maintenance_date?: string | null;
  next_maintenance_date?: string | null;
  maintenance_interval_months?: number | null;
  interval_basis?: string | null;
  last_efficiency_check?: string | null;
  next_efficiency_check?: string | null;
  efficiency_interval_months?: number | null;
  warranty_expires_on?: string | null;
  notes?: string | null;
}

export function SystemForm({
  action,
  customerId,
  properties,
  defaults = {},
  isNew,
  redirectTo,
  orgDefaultInterval,
}: {
  action: (fd: FormData) => Promise<Result>;
  customerId: string;
  properties: { id: string; label: string | null; address: string; municipality: string | null }[];
  defaults?: SystemDefaults;
  isNew?: boolean;
  redirectTo?: string;
  orgDefaultInterval: number;
}) {
  const d = defaults;
  const v = (x: unknown) => (x === null || x === undefined ? "" : String(x));
  return (
    <ActionForm action={action} redirectTo={redirectTo} className="grid gap-4 lg:grid-cols-3">
      <input type="hidden" name="customer_id" value={customerId} />
      <div className="grid gap-4 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Dati tecnici</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipologia" htmlFor="category" required>
              <NativeSelect id="category" name="category" defaultValue={d.category ?? "caldaia_condensazione"}>
                {SYSTEM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {SYSTEM_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Ubicazione (immobile)" htmlFor="property_id">
              <NativeSelect id="property_id" name="property_id" defaultValue={d.property_id ?? properties[0]?.id ?? ""}>
                <option value="">Non specificata</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {[p.label, p.address, p.municipality].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Marca" htmlFor="manufacturer">
              <Input id="manufacturer" name="manufacturer" defaultValue={v(d.manufacturer)} />
            </Field>
            <Field label="Modello" htmlFor="model">
              <Input id="model" name="model" defaultValue={v(d.model)} />
            </Field>
            <Field label="Matricola" htmlFor="serial_number">
              <Input id="serial_number" name="serial_number" defaultValue={v(d.serial_number)} />
            </Field>
            <Field label="Data di installazione" htmlFor="installation_date">
              <Input id="installation_date" name="installation_date" type="date" defaultValue={v(d.installation_date)} />
            </Field>
            <Field label="Potenza termica (kW)" htmlFor="thermal_power_kw">
              <Input id="thermal_power_kw" name="thermal_power_kw" inputMode="decimal" defaultValue={v(d.thermal_power_kw)} />
            </Field>
            <Field label="Combustibile" htmlFor="fuel_type">
              <Input id="fuel_type" name="fuel_type" list="fuel-types" defaultValue={v(d.fuel_type)} />
              <datalist id="fuel-types">
                {["Gas naturale", "GPL", "Gasolio", "Pellet", "Legna", "Cippato", "Energia elettrica", "Teleriscaldamento"].map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </Field>
            <Field label="Refrigerante" htmlFor="refrigerant_type">
              <Input id="refrigerant_type" name="refrigerant_type" placeholder="Es. R32, R410A" defaultValue={v(d.refrigerant_type)} />
            </Field>
            <Field label="Quantità refrigerante (kg)" htmlFor="refrigerant_kg">
              <Input id="refrigerant_kg" name="refrigerant_kg" inputMode="decimal" defaultValue={v(d.refrigerant_kg)} />
            </Field>
            <Field label="Codice catasto regionale" htmlFor="regional_code">
              <Input id="regional_code" name="regional_code" defaultValue={v(d.regional_code)} />
            </Field>
            <Field label="Codice impianto CIRCE" htmlFor="circe_code">
              <Input id="circe_code" name="circe_code" defaultValue={v(d.circe_code)} />
            </Field>
            <Field label="Scadenza garanzia" htmlFor="warranty_expires_on">
              <Input id="warranty_expires_on" name="warranty_expires_on" type="date" defaultValue={v(d.warranty_expires_on)} />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Note</CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea name="notes" defaultValue={v(d.notes)} aria-label="Note" />
          </CardContent>
        </Card>
      </div>
      <div className="grid content-start gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Manutenzione ordinaria</CardTitle>
            <CardDescription>
              Imposta la periodicità secondo le istruzioni del costruttore e le norme applicabili. Se vuoto si usa l&apos;impostazione aziendale
              ({orgDefaultInterval} mesi o quella della tipologia).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field label="Periodicità (mesi)" htmlFor="maintenance_interval_months">
              <Input id="maintenance_interval_months" name="maintenance_interval_months" type="number" min={1} max={120} defaultValue={v(d.maintenance_interval_months)} />
            </Field>
            <Field label="Riferimento della periodicità" htmlFor="interval_basis">
              <Input id="interval_basis" name="interval_basis" placeholder="Es. libretto del costruttore" defaultValue={v(d.interval_basis)} />
            </Field>
            {isNew && (
              <Field label="Ultima manutenzione" htmlFor="last_maintenance_date">
                <Input id="last_maintenance_date" name="last_maintenance_date" type="date" />
              </Field>
            )}
            <Field
              label="Prossima manutenzione"
              htmlFor="next_maintenance_date"
              hint={isNew ? "Se vuota viene calcolata dall'ultima manutenzione o dall'installazione." : "Modificandola sposti la scadenza aperta."}
            >
              <Input id="next_maintenance_date" name="next_maintenance_date" type="date" defaultValue={v(d.next_maintenance_date)} />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Controllo di efficienza energetica</CardTitle>
            <CardDescription>Gestito separatamente dalla manutenzione ordinaria.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field label="Ultimo controllo" htmlFor="last_efficiency_check">
              <Input id="last_efficiency_check" name="last_efficiency_check" type="date" defaultValue={v(d.last_efficiency_check)} />
            </Field>
            <Field label="Prossimo controllo" htmlFor="next_efficiency_check">
              <Input id="next_efficiency_check" name="next_efficiency_check" type="date" defaultValue={v(d.next_efficiency_check)} />
            </Field>
            <Field label="Periodicità (mesi)" htmlFor="efficiency_interval_months">
              <Input id="efficiency_interval_months" name="efficiency_interval_months" type="number" min={1} max={120} defaultValue={v(d.efficiency_interval_months)} />
            </Field>
          </CardContent>
        </Card>
        <SubmitButton className="w-full">{isNew ? "Registra impianto" : "Salva modifiche"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
