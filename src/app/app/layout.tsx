import type { Metadata } from "next";
import { requireContext } from "@/lib/auth";
import { getNotifications } from "@/lib/notifications";
import { getLocale } from "@/lib/i18n-server";
import { trialDaysLeft, hasFeature } from "@/lib/plans";
import { AppShell, type NavKey } from "@/components/shell/app-shell";

export const metadata: Metadata = { robots: { index: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const [notifications, locale] = await Promise.all([getNotifications(ctx), getLocale()]);

  const technician = ctx.role === "technician";
  const admin = ctx.role === "owner" || ctx.role === "admin";
  const nav: { key: NavKey; locked: boolean }[] = technician
    ? [
        { key: "myday", locked: false },
        { key: "calendar", locked: false },
        { key: "customers", locked: false },
        { key: "systems", locked: false },
      ]
    : [
        { key: "dashboard", locked: false },
        { key: "customers", locked: false },
        { key: "systems", locked: false },
        { key: "maintenance", locked: false },
        { key: "calendar", locked: false },
        { key: "technicians", locked: !hasFeature(ctx.subscription, "technicians") },
        { key: "communications", locked: false },
        { key: "import", locked: !hasFeature(ctx.subscription, "circe_import") },
        { key: "documents", locked: !hasFeature(ctx.subscription, "documents") },
        { key: "reports", locked: !hasFeature(ctx.subscription, "reports") },
        ...(admin ? [{ key: "billing" as NavKey, locked: false }, { key: "settings" as NavKey, locked: false }] : []),
      ];

  return (
    <AppShell
      nav={nav}
      locale={locale}
      notifications={notifications}
      user={{ email: ctx.email, name: ctx.fullName, role: ctx.role }}
      org={{ id: ctx.org.id, name: ctx.org.name, brandColor: ctx.plan === "business" ? ctx.org.brand_color : null }}
      memberships={ctx.memberships}
      trialDays={trialDaysLeft(ctx.subscription)}
      readOnly={!ctx.plan}
    >
      {children}
    </AppShell>
  );
}
