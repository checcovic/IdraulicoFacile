"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";

type Result = { ok: true; data?: unknown; message?: string } | { ok: false; error: string };

/**
 * Form wired to a server action that returns an ActionResult. Shows toasts, refreshes the
 * route on success and optionally navigates.
 */
export function ActionForm({
  action,
  children,
  successMessage,
  redirectTo,
  onSuccess,
  className,
  resetOnSuccess,
}: {
  action: (formData: FormData) => Promise<Result>;
  children: React.ReactNode;
  successMessage?: string;
  /** Path to navigate to on success. "{id}" is replaced with the returned data.id. */
  redirectTo?: string;
  onSuccess?: (data: unknown) => void;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const router = useRouter();
  const ref = React.useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      className={className}
      action={async (fd) => {
        const res = await action(fd);
        if (!res) return; // the action redirected
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(res.message ?? successMessage ?? "Salvato");
        if (resetOnSuccess) ref.current?.reset();
        onSuccess?.(res.data);
        if (redirectTo) {
          const id = (res.data as { id?: string } | undefined)?.id ?? "";
          router.push(redirectTo.replace("{id}", encodeURIComponent(id)));
        }
        else router.refresh();
      }}
    >
      {children}
    </form>
  );
}

export function SubmitButton({ children, ...props }: ButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}

/** Button that calls a server action directly (no form fields), with optional confirm. */
export function ActionButton({
  action,
  children,
  confirm,
  successMessage,
  redirectTo,
  ...props
}: Omit<ButtonProps, "onClick" | "action"> & {
  action: () => Promise<Result>;
  confirm?: string;
  successMessage?: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <Button
      {...props}
      disabled={pending || props.disabled}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          const res = await action();
          if (!res) return;
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success(res.message ?? successMessage ?? "Fatto");
          if (redirectTo) router.push(redirectTo);
          else router.refresh();
        });
      }}
    >
      {pending && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}
