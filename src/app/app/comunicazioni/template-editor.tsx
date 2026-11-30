"use client";
import * as React from "react";
import { Pencil } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/primitives";
import { renderTemplate, SAMPLE_VARS, TEMPLATE_VARIABLES } from "@/lib/reminders/templates";
import { updateTemplate } from "./actions";

export function TemplateEditor({
  template,
  disabled,
}: {
  template: { id: string; name: string; subject: string | null; body: string; active: boolean };
  disabled?: boolean;
}) {
  const [subject, setSubject] = React.useState(template.subject ?? "");
  const [body, setBody] = React.useState(template.body);
  const ref = React.useRef<HTMLTextAreaElement>(null);

  const insert = (token: string) => {
    const el = ref.current;
    if (!el) return setBody((b) => b + token);
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + token + body.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + token.length;
    });
  };

  return (
    <FormDialog trigger={<><Pencil /> Modifica</>} title={`Modello: ${template.name}`} action={updateTemplate.bind(null, template.id)} wide disabled={disabled}>
      <Field label="Nome" htmlFor="t_name">
        <Input id="t_name" name="name" defaultValue={template.name} required />
      </Field>
      <Field label="Oggetto" htmlFor="t_subject">
        <Input id="t_subject" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required />
      </Field>
      <Field label="Testo" htmlFor="t_body">
        <Textarea id="t_body" name="body" ref={ref} rows={8} value={body} onChange={(e) => setBody(e.target.value)} required />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {TEMPLATE_VARIABLES.map((v) => (
          <button key={v.token} type="button" onClick={() => insert(v.token)} title={v.label} className="rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-xs hover:bg-accent">
            {v.token}
          </button>
        ))}
      </div>
      <div className="rounded-lg border bg-muted/30 p-3 text-sm">
        <p className="mb-1 text-xs font-medium text-muted-foreground">Anteprima con dati di esempio</p>
        <p className="font-medium">{renderTemplate(subject, SAMPLE_VARS)}</p>
        <p className="mt-2 whitespace-pre-wrap">{renderTemplate(body, SAMPLE_VARS)}</p>
      </div>
      <Checkbox name="active" defaultChecked={template.active} label="Modello attivo" />
    </FormDialog>
  );
}
