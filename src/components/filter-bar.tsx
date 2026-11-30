import * as React from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/primitives";

/** GET-form filter bar: works without JavaScript and keeps filters in the URL (shareable, back-button friendly). */
export function FilterBar({
  action,
  q,
  placeholder = "Cerca…",
  children,
}: {
  action: string;
  q?: string;
  placeholder?: string;
  children?: React.ReactNode;
}) {
  return (
    <form action={action} method="get" className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative min-w-0 flex-1 sm:min-w-56">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder={placeholder} className="pl-8" />
      </div>
      {children}
      <Button type="submit" variant="secondary">
        Filtra
      </Button>
    </form>
  );
}

export function FilterSelect({
  name,
  value,
  options,
  placeholder,
  className,
}: {
  name: string;
  value?: string;
  options: { value: string; label: string }[];
  placeholder: string;
  className?: string;
}) {
  return (
    <NativeSelect name={name} defaultValue={value ?? ""} className={className ?? "sm:w-44"} aria-label={placeholder}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </NativeSelect>
  );
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
}
