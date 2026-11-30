import { CalendarPlus, CheckCircle2, Pencil } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { Checkbox, Field, Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import { romeToday } from "@/lib/format";
import { completeMaintenance, updateMaintenance } from "@/app/app/manutenzioni/actions";
import { saveAppointment } from "@/app/app/calendario/actions";

export interface TechnicianOption {
  id: string;
  full_name: string;
}

export function CompleteMaintenanceDialog({
  recordId,
  defaultPrice,
  technicians,
  technicianId,
  allowPhotos,
  triggerVariant = "default",
}: {
  recordId: string;
  defaultPrice?: number | null;
  technicians: TechnicianOption[];
  technicianId?: string | null;
  allowPhotos?: boolean;
  triggerVariant?: "default" | "outline";
}) {
  return (
    <FormDialog
      trigger={<><CheckCircle2 /> Segna come completata</>}
      triggerVariant={triggerVariant}
      title="Completa manutenzione"
      description="La prossima scadenza viene calcolata con la periodicità configurata per l'impianto."
      action={completeMaintenance}
      submitLabel="Conferma"
    >
      <input type="hidden" name="record_id" value={recordId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data esecuzione" htmlFor="completed_on" required>
          <Input id="completed_on" name="completed_on" type="date" defaultValue={romeToday()} max={romeToday()} required />
        </Field>
        <Field label="Importo (€)" htmlFor="price">
          <Input id="price" name="price" inputMode="decimal" defaultValue={defaultPrice ?? ""} placeholder="0,00" />
        </Field>
      </div>
      {technicians.length > 0 && (
        <Field label="Tecnico" htmlFor="technician_id">
          <NativeSelect id="technician_id" name="technician_id" defaultValue={technicianId ?? ""}>
            <option value="">—</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <Field label="Note sull'intervento" htmlFor="notes">
        <Textarea id="notes" name="notes" maxLength={4000} />
      </Field>
      {allowPhotos && (
        <Field label="Fotografie" htmlFor="photos" hint="Facoltative, massimo 10 immagini.">
          <Input id="photos" name="photos" type="file" accept="image/*" capture="environment" multiple />
        </Field>
      )}
      <Checkbox name="create_next" defaultChecked label="Crea la prossima scadenza" />
    </FormDialog>
  );
}

export function EditMaintenanceDialog({
  record,
  technicians,
}: {
  record: { id: string; due_date: string; status: string; technician_id: string | null; price: number | null; notes: string | null; is_recurring: boolean };
  technicians: TechnicianOption[];
}) {
  return (
    <FormDialog trigger={<><Pencil /> Modifica</>} title="Modifica scadenza" action={updateMaintenance}>
      <input type="hidden" name="id" value={record.id} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Scadenza" htmlFor="due_date" required>
          <Input id="due_date" name="due_date" type="date" defaultValue={record.due_date} required />
        </Field>
        <Field label="Stato" htmlFor="status">
          <NativeSelect id="status" name="status" defaultValue={record.status}>
            <option value="programmata">Programmata</option>
            <option value="da_contattare">Da contattare</option>
            <option value="annullata">Annullata</option>
          </NativeSelect>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tecnico" htmlFor="technician_id">
          <NativeSelect id="technician_id" name="technician_id" defaultValue={record.technician_id ?? ""}>
            <option value="">Non assegnato</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Prezzo previsto (€)" htmlFor="price">
          <Input id="price" name="price" inputMode="decimal" defaultValue={record.price ?? ""} />
        </Field>
      </div>
      <Field label="Note" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={record.notes ?? ""} />
      </Field>
      <Checkbox name="is_recurring" defaultChecked={record.is_recurring} label="Manutenzione ricorrente (al completamento crea la scadenza successiva)" />
    </FormDialog>
  );
}

export function ScheduleAppointmentDialog({
  customerId,
  systemId,
  maintenanceRecordId,
  address,
  technicians,
  defaultTechnicianId,
  defaultDate,
  durationMinutes,
  label = "Fissa appuntamento",
  triggerVariant = "outline",
}: {
  customerId: string;
  systemId?: string;
  maintenanceRecordId?: string;
  address?: string | null;
  technicians: TechnicianOption[];
  defaultTechnicianId?: string | null;
  defaultDate?: string;
  durationMinutes: number;
  label?: string;
  triggerVariant?: "default" | "outline";
}) {
  const today = romeToday();
  return (
    <FormDialog
      trigger={<><CalendarPlus /> {label}</>}
      triggerVariant={triggerVariant}
      title="Nuovo appuntamento"
      description="Il sistema impedisce di assegnare a un tecnico due appuntamenti sovrapposti."
      action={saveAppointment}
    >
      <input type="hidden" name="customer_id" value={customerId} />
      {systemId && <input type="hidden" name="system_id" value={systemId} />}
      {maintenanceRecordId && <input type="hidden" name="maintenance_record_id" value={maintenanceRecordId} />}
      <input type="hidden" name="status" value="confermato" />
      <Field label="Titolo" htmlFor="title">
        <Input id="title" name="title" defaultValue="Manutenzione ordinaria" required />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Data" htmlFor="date" required>
          <Input id="date" name="date" type="date" defaultValue={defaultDate && defaultDate >= today ? defaultDate : today} min={today} required />
        </Field>
        <Field label="Ora" htmlFor="start_time" required>
          <Input id="start_time" name="start_time" type="time" defaultValue="09:00" step={900} required />
        </Field>
        <Field label="Durata (min)" htmlFor="duration_minutes">
          <Input id="duration_minutes" name="duration_minutes" type="number" min={15} max={600} step={15} defaultValue={durationMinutes} />
        </Field>
      </div>
      <Field label="Tecnico" htmlFor="technician_id">
        <NativeSelect id="technician_id" name="technician_id" defaultValue={defaultTechnicianId ?? ""}>
          <option value="">Da assegnare</option>
          {technicians.map((t) => (
            <option key={t.id} value={t.id}>
              {t.full_name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Indirizzo" htmlFor="address">
        <Input id="address" name="address" defaultValue={address ?? ""} />
      </Field>
      <Field label="Note" htmlFor="appt_notes">
        <Textarea id="appt_notes" name="notes" />
      </Field>
    </FormDialog>
  );
}
