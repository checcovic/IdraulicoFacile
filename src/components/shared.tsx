import * as React from "react";
import Link from "next/link";
import { Lock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge, Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { MAINTENANCE_STATUS_LABELS, APPOINTMENT_STATUS_LABELS, type EffectiveMaintenanceStatus, type AppointmentStatus } from "@/lib/domain";
import { FEATURE_LABELS, PLANS, minimumPlanFor, type Feature } from "@/lib/plans";

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      <div className="mb-3 flex size-10 items-center justify-center rounded-lg border bg-muted/50">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const MAINT_TONES: Record<EffectiveMaintenanceStatus, React.ComponentProps<typeof Badge>["tone"]> = {
  programmata: "blue",
  in_scadenza: "amber",
  scaduta: "red",
  completata: "green",
  annullata: "neutral",
  da_contattare: "violet",
};
export function MaintenanceStatusBadge({ status }: { status: string }) {
  const s = status as EffectiveMaintenanceStatus;
  return <Badge tone={MAINT_TONES[s] ?? "neutral"}>{MAINTENANCE_STATUS_LABELS[s] ?? status}</Badge>;
}

const APPT_TONES: Record<AppointmentStatus, React.ComponentProps<typeof Badge>["tone"]> = {
  richiesto: "amber",
  confermato: "blue",
  in_corso: "violet",
  completato: "green",
  annullato: "neutral",
};
export function AppointmentStatusBadge({ status }: { status: string }) {
  const s = status as AppointmentStatus;
  return <Badge tone={APPT_TONES[s] ?? "neutral"}>{APPOINTMENT_STATUS_LABELS[s] ?? status}</Badge>;
}

/** Shown in place of a page when the plan doesn't include the feature. */
export function UpgradeNotice({ feature }: { feature: Feature }) {
  const plan = PLANS[minimumPlanFor(feature)];
  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <EmptyState
        icon={Lock}
        title={`${FEATURE_LABELS[feature]} non è incluso nel tuo piano`}
        description={`Questa funzione è disponibile dal piano ${plan.name} (€${plan.monthlyPrice}/mese).`}
        action={
          <Button asChild>
            <Link href="/app/abbonamento">Vedi i piani</Link>
          </Button>
        }
      />
    </Card>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "danger" | "warning";
  href?: string;
}) {
  const body = (
    <Card className={cn("p-4 transition-colors", href && "hover:border-foreground/20")}>
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        {Icon && (
          <Icon
            className={cn(
              "size-4 text-muted-foreground",
              tone === "danger" && "text-destructive",
              tone === "warning" && "text-[color:var(--warning)]",
            )}
          />
        )}
      </div>
      <p className="tabular mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function DetailList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{it.label}</dt>
          <dd className="mt-0.5 break-words text-sm">{it.value === null || it.value === undefined || it.value === "" ? "—" : it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Pagination({ page, pageSize, total, hrefFor }: { page: number; pageSize: number; total: number; hrefFor: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t px-3 py-2.5 text-sm text-muted-foreground">
      <span className="tabular">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} di {total}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild disabled={page <= 1}>
          {page <= 1 ? <span aria-disabled>Precedente</span> : <Link href={hrefFor(page - 1)}>Precedente</Link>}
        </Button>
        <Button variant="outline" size="sm" asChild disabled={page >= pages}>
          {page >= pages ? <span aria-disabled>Successiva</span> : <Link href={hrefFor(page + 1)}>Successiva</Link>}
        </Button>
      </div>
    </div>
  );
}
