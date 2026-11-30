"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  BarChart3, Bell, Building2, CalendarDays, Check, ChevronsLeft, ChevronsRight, ClipboardList, CreditCard,
  FileText, Flame, FileUp, LayoutDashboard, Languages, Lock, LogOut, Mail, Menu, Monitor, Moon, Search, Settings,
  Sun, Users, Wrench, Smartphone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import {
  Dialog, DialogContent, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/overlays";
import { translate, type Locale, type MessageKey } from "@/lib/i18n";
import { ROLE_LABELS, type Role } from "@/lib/domain";
import type { AppNotification } from "@/lib/notifications";
import { CommandSearch } from "./command-search";
import { setLocale } from "@/app/app/shell-actions";
import { signOut, switchOrganization } from "@/app/(auth)/actions";

export type NavKey =
  | "dashboard" | "customers" | "systems" | "maintenance" | "calendar" | "technicians" | "communications"
  | "import" | "documents" | "reports" | "billing" | "settings" | "myday";

const NAV: Record<NavKey, { href: string; icon: React.ComponentType<{ className?: string }>; label: MessageKey }> = {
  dashboard: { href: "/app", icon: LayoutDashboard, label: "nav.dashboard" },
  myday: { href: "/app/tecnico", icon: Smartphone, label: "nav.myday" },
  customers: { href: "/app/clienti", icon: Users, label: "nav.customers" },
  systems: { href: "/app/impianti", icon: Flame, label: "nav.systems" },
  maintenance: { href: "/app/manutenzioni", icon: Wrench, label: "nav.maintenance" },
  calendar: { href: "/app/calendario", icon: CalendarDays, label: "nav.calendar" },
  technicians: { href: "/app/tecnici", icon: ClipboardList, label: "nav.technicians" },
  communications: { href: "/app/comunicazioni", icon: Mail, label: "nav.communications" },
  import: { href: "/app/importazione", icon: FileUp, label: "nav.import" },
  documents: { href: "/app/documenti", icon: FileText, label: "nav.documents" },
  reports: { href: "/app/report", icon: BarChart3, label: "nav.reports" },
  billing: { href: "/app/abbonamento", icon: CreditCard, label: "nav.billing" },
  settings: { href: "/app/impostazioni", icon: Settings, label: "nav.settings" },
};

interface ShellProps {
  children: React.ReactNode;
  nav: { key: NavKey; locked: boolean }[];
  locale: Locale;
  notifications: AppNotification[];
  user: { email: string; name: string | null; role: Role };
  org: { id: string; name: string; brandColor: string | null };
  memberships: { organization_id: string; role: Role; name: string }[];
  trialDays: number | null;
  readOnly: boolean;
}

export function AppShell(props: ShellProps) {
  const { children, locale, org, trialDays, readOnly } = props;
  const t = (k: MessageKey, v?: Record<string, string | number>) => translate(locale, k, v);
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const pathname = usePathname();

  React.useEffect(() => {
    setCollapsed(localStorage.getItem("sd_sidebar") === "collapsed");
  }, []);
  React.useEffect(() => setMobileOpen(false), [pathname]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem("sd_sidebar", c ? "expanded" : "collapsed");
      return !c;
    });
  };

  const brandStyle = org.brandColor ? ({ "--primary": org.brandColor, "--ring": org.brandColor } as React.CSSProperties) : undefined;

  return (
    <div className="flex min-h-dvh" style={brandStyle}>
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 md:flex",
          collapsed ? "w-[60px]" : "w-60",
        )}
      >
        <SidebarContent {...props} t={t} collapsed={collapsed} />
        <div className="border-t p-2">
          <Button
            variant="ghost"
            size="sm"
            className={cn("w-full justify-start text-muted-foreground", collapsed && "justify-center px-0")}
            onClick={toggle}
            aria-label={collapsed ? t("shell.expand") : t("shell.collapse")}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
            {!collapsed && t("shell.collapse")}
          </Button>
        </div>
      </aside>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent side="left" className="flex flex-col bg-sidebar">
          <DialogTitle className="sr-only">Menu</DialogTitle>
          <SidebarContent {...props} t={t} collapsed={false} />
        </DialogContent>
      </Dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-5">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Apri menu">
            <Menu />
          </Button>
          <button
            onClick={() => setSearchOpen(true)}
            className="flex h-9 w-full max-w-md items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-muted"
          >
            <Search className="size-4" />
            <span className="truncate">{t("shell.search")}</span>
            <kbd className="ml-auto hidden rounded border bg-background px-1.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <NotificationsBell notifications={props.notifications} t={t} />
            <ThemeMenu t={t} />
            <UserMenu {...props} t={t} />
          </div>
        </header>
        {(trialDays !== null || readOnly) && (
          <div
            className={cn(
              "flex items-center justify-center gap-3 border-b px-4 py-1.5 text-center text-[13px]",
              readOnly ? "bg-destructive/10 text-destructive" : "bg-accent text-accent-foreground",
            )}
          >
            <span>{readOnly ? t("shell.readonly") : t("shell.trial", { days: trialDays ?? 0 })}</span>
            {(props.user.role === "owner" || props.user.role === "admin") && (
              <Link href="/app/abbonamento" className="font-medium underline underline-offset-2">
                Scegli un piano
              </Link>
            )}
          </div>
        )}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}

function SidebarContent({
  nav,
  org,
  collapsed,
  t,
}: ShellProps & { collapsed: boolean; t: (k: MessageKey) => string }) {
  const pathname = usePathname();
  return (
    <>
      <div className={cn("flex h-14 items-center border-b px-4", collapsed && "justify-center px-0")}>
        <Link href="/app" aria-label="Dashboard">
          <Logo collapsed={collapsed} />
        </Link>
      </div>
      {!collapsed && (
        <div className="px-4 pb-1 pt-3">
          <p className="truncate text-xs font-medium text-muted-foreground" title={org.name}>
            <Building2 className="mr-1 inline size-3 align-[-2px]" />
            {org.name}
          </p>
        </div>
      )}
      <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {nav.map(({ key, locked }) => {
          const item = NAV[key];
          const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={key}
              href={item.href}
              title={collapsed ? t(item.label) : undefined}
              className={cn(
                "group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] transition-colors",
                active ? "bg-accent font-medium text-accent-foreground" : "text-foreground/75 hover:bg-muted hover:text-foreground",
                collapsed && "justify-center px-0",
              )}
            >
              <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
              {!collapsed && <span className="truncate">{t(item.label)}</span>}
              {!collapsed && locked && <Lock className="ml-auto size-3 text-muted-foreground" aria-label="Non incluso nel piano" />}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

function NotificationsBell({ notifications, t }: { notifications: AppNotification[]; t: (k: MessageKey) => string }) {
  const dot = { red: "bg-destructive", amber: "bg-warning", blue: "bg-primary" };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("shell.notifications")} className="relative">
          <Bell />
          {notifications.length > 0 && (
            <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
              {notifications.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <div className="border-b px-4 py-3 text-sm font-semibold">{t("shell.notifications")}</div>
        {notifications.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("shell.noNotifications")}</p>
        ) : (
          <ul className="max-h-96 overflow-y-auto py-1">
            {notifications.map((n) => (
              <li key={n.id}>
                <Link href={n.href} className="flex gap-3 px-4 py-2.5 hover:bg-muted">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot[n.tone])} />
                  <span>
                    <span className="block text-sm font-medium">{n.title}</span>
                    <span className="block text-xs text-muted-foreground">{n.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ThemeMenu({ t }: { t: (k: MessageKey) => string }) {
  const { theme, setTheme } = useTheme();
  const options = [
    { value: "light", label: "Chiaro", icon: Sun },
    { value: "dark", label: "Scuro", icon: Moon },
    { value: "system", label: "Sistema", icon: Monitor },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("shell.theme")}>
          <Sun className="dark:hidden" />
          <Moon className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {options.map((o) => (
          <DropdownMenuItem key={o.value} onSelect={() => setTheme(o.value)}>
            <o.icon /> {o.label}
            {theme === o.value && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu({ user, memberships, org, locale, t }: ShellProps & { t: (k: MessageKey) => string }) {
  const router = useRouter();
  const initials = (user.name || user.email).split(/\s|@/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account" className="rounded-full">
          <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {initials}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <span className="block truncate text-sm font-medium text-foreground">{user.name || user.email}</span>
          <span className="block truncate font-normal">{user.email} · {ROLE_LABELS[user.role]}</span>
        </DropdownMenuLabel>
        {memberships.length > 1 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Aziende</DropdownMenuLabel>
            {memberships.map((m) => (
              <DropdownMenuItem key={m.organization_id} onSelect={() => switchOrganization(m.organization_id)}>
                <Building2 /> <span className="truncate">{m.name}</span>
                {m.organization_id === org.id && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await setLocale(locale === "it" ? "en" : "it");
            router.refresh();
          }}
        >
          <Languages /> {t("shell.language")}: {locale === "it" ? "Italiano → English" : "English → Italiano"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOut()}>
          <LogOut /> {t("shell.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
