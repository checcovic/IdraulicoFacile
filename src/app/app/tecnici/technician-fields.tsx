import { Checkbox, Field, Input, Textarea } from "@/components/ui/primitives";

const DAYS: [string, string][] = [
  ["mon", "Lunedì"],
  ["tue", "Martedì"],
  ["wed", "Mercoledì"],
  ["thu", "Giovedì"],
  ["fri", "Venerdì"],
  ["sat", "Sabato"],
  ["sun", "Domenica"],
];

export function TechnicianFields({
  t,
  defaultHours,
}: {
  t?: { full_name: string; phone: string | null; email: string | null; color: string; availability_notes: string | null; active: boolean; working_hours: Record<string, [string, string] | null> | null };
  defaultHours: Record<string, [string, string] | null>;
}) {
  const hours = t?.working_hours ?? defaultHours;
  return (
    <>
      <div className="grid grid-cols-[1fr_80px] gap-3">
        <Field label="Nome e cognome" htmlFor="full_name" required>
          <Input id="full_name" name="full_name" defaultValue={t?.full_name} required />
        </Field>
        <Field label="Colore" htmlFor="color">
          <Input id="color" name="color" type="color" defaultValue={t?.color ?? "#2563eb"} className="h-9 p-1" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Telefono" htmlFor="phone">
          <Input id="phone" name="phone" type="tel" defaultValue={t?.phone ?? ""} />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" defaultValue={t?.email ?? ""} />
        </Field>
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-[13px] font-medium">Orario di lavoro</legend>
        {DAYS.map(([k, label]) => (
          <div key={k} className="grid grid-cols-[120px_1fr_1fr] items-center gap-2 text-sm">
            <Checkbox name={`wh_${k}_on`} defaultChecked={!!hours[k]} label={label} />
            <Input name={`wh_${k}_from`} type="time" defaultValue={hours[k]?.[0] ?? "08:00"} className="h-8" aria-label={`${label} dalle`} />
            <Input name={`wh_${k}_to`} type="time" defaultValue={hours[k]?.[1] ?? "17:00"} className="h-8" aria-label={`${label} alle`} />
          </div>
        ))}
      </fieldset>
      <Field label="Disponibilità e note" htmlFor="availability_notes" hint="Es. ferie, reperibilità, zone coperte.">
        <Textarea id="availability_notes" name="availability_notes" defaultValue={t?.availability_notes ?? ""} />
      </Field>
      <Checkbox name="active" defaultChecked={t?.active ?? true} label="Tecnico attivo" />
    </>
  );
}
