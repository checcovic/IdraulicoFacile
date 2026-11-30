"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/primitives";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/overlays";
import { inviteMember } from "./actions";

export function InviteDialog({ allowTechnician }: { allowTechnician: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [link, setLink] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setLink(null);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Invita utente
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invita un collaboratore</DialogTitle>
          <DialogDescription>Riceverà un link valido 7 giorni. Dovrà accedere o registrarsi con lo stesso indirizzo email.</DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="grid gap-3">
            <p className="text-sm">Link di invito:</p>
            <div className="flex gap-2">
              <Input readOnly value={link} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copia link"
                onClick={async () => {
                  await navigator.clipboard.writeText(link);
                  toast.success("Link copiato");
                }}
              >
                <Copy />
              </Button>
            </div>
            <DialogFooter>
              <Button onClick={() => setOpen(false)}>Fatto</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              start(async () => {
                const res = await inviteMember(fd);
                if (!res.ok) return void toast.error(res.error);
                toast.success(res.message ?? "Invito creato");
                setLink(res.data?.link ?? null);
                router.refresh();
              });
            }}
          >
            <Field label="Email" htmlFor="inv_email" required>
              <Input id="inv_email" name="email" type="email" required />
            </Field>
            <Field label="Ruolo" htmlFor="inv_role">
              <NativeSelect id="inv_role" name="role" defaultValue={allowTechnician ? "technician" : "office"}>
                {allowTechnician && <option value="technician">Tecnico — vede solo i propri appuntamenti</option>}
                <option value="office">Ufficio — gestisce clienti, impianti e calendario</option>
                <option value="admin">Amministratore — anche impostazioni e utenti</option>
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Annulla
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />} Crea invito
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
