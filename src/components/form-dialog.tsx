"use client";
import * as React from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/overlays";

type Result = { ok: true; data?: unknown; message?: string } | { ok: false; error: string };

/** A button that opens a dialog containing a server-action form. Closes on success. */
export function FormDialog({
  trigger,
  triggerVariant = "outline",
  triggerSize = "sm",
  title,
  description,
  action,
  submitLabel = "Salva",
  children,
  successMessage,
  redirectTo,
  wide,
  disabled,
}: {
  trigger: React.ReactNode;
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  title: string;
  description?: string;
  action: (fd: FormData) => Promise<Result>;
  submitLabel?: string;
  children: React.ReactNode;
  successMessage?: string;
  redirectTo?: string;
  wide?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize} disabled={disabled}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent className={wide ? "max-w-2xl" : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <ActionForm action={action} successMessage={successMessage} redirectTo={redirectTo} onSuccess={() => setOpen(false)} className="grid gap-4">
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Annulla
            </Button>
            <SubmitButton>{submitLabel}</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
