import Link from "next/link";
import type { ReactNode } from "react";
import { UserRound } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { SPACE_LABELS, type Space } from "@/lib/rbac/spaces";
import { Logo } from "@/components/shell/logo";
import { NavLinks } from "@/components/shell/nav-links";
import { SignOutButton, ThemeToggle } from "@/components/shell/user-actions";
import { NotificationLink } from "@/components/notifications/notification-link";
import { endSupportAccessAction } from "@/modules/support/support.actions";
import { TenantLogoImage, TenantThemeStyle } from "@/components/tenants/tenant-brand";
import type { BrandColors } from "@/modules/tenants/branding";

type AppShellProps = {
  space: Space;
  nav: NavItem[];
  userName: string;
  unreadNotifications: number;
  /** Bandeau d'alerte (ex. facture ZAHFIT en retard). */
  alert?: { message: string; href?: string };
  /** Accès du support ZahDigit en cours (lecture seule). */
  support?: { agentName: string; targetName: string; roleLabel: string; until: string };
  /** Charte graphique et logo de la salle (absent pour le Super Admin). */
  brand?: { tenantName: string; colors: BrandColors; logoSrc: string | null };
  children: ReactNode;
};

const PROFILE_HREF: Record<Space, string> = {
  "super-admin": "/super-admin/profil",
  admin: "/admin/profil",
  reception: "/reception/profil",
  coach: "/coach/profil",
  member: "/member/profil",
};

const NOTIFICATIONS_HREF: Record<Space, string> = {
  "super-admin": "/super-admin/notifications",
  admin: "/admin/notifications",
  reception: "/reception/notifications",
  coach: "/coach/notifications",
  member: "/member/notifications",
};

export function AppShell(props: AppShellProps) {
  const brand = props.brand;
  return (
    <div className="tenant-theme flex min-h-screen flex-1 flex-col md:block md:h-screen md:min-h-0 md:overflow-hidden">
      {brand && <TenantThemeStyle colors={brand.colors} />}
      <aside className="flex flex-col gap-6 bg-sidebar p-4 text-sidebar-foreground md:fixed md:inset-y-0 md:left-0 md:z-40 md:h-screen md:w-64 md:overflow-y-auto">
        <div className="flex items-center justify-between md:block">
          {brand?.logoSrc ? (
            <TenantLogoImage src={brand.logoSrc} name={brand.tenantName} />
          ) : (
            <Logo className="text-sidebar-foreground" />
          )}
          <p className="text-xs uppercase tracking-wider opacity-70 md:mt-3">
            {SPACE_LABELS[props.space]}
          </p>
          {brand && <p className="hidden truncate text-sm font-medium md:mt-1 md:block">{brand.tenantName}</p>}
        </div>
        <nav aria-label="Navigation principale" className="flex-1">
          <NavLinks items={props.nav} />
        </nav>
        <div className="border-t border-sidebar-border pt-4">
          <SignOutButton className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:ml-64 md:h-screen md:min-h-0 md:overflow-y-auto">
        <header className="sticky top-0 z-30 flex items-center justify-end gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur md:px-8">
          <span className="mr-auto truncate text-sm font-medium">{SPACE_LABELS[props.space]}</span>
          <ThemeToggle />
          <NotificationLink href={NOTIFICATIONS_HREF[props.space]} unreadCount={props.unreadNotifications} />
          <Link
            href={PROFILE_HREF[props.space]}
            aria-label="Mon profil"
            className="inline-flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted">
              <UserRound className="size-4" aria-hidden />
            </span>
            <span className="hidden max-w-36 truncate font-medium sm:block">{props.userName}</span>
          </Link>
        </header>
        {props.support && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-destructive/50 bg-destructive/10 px-4 py-2 text-sm md:px-8"
          >
            <p className="flex-1">
              <strong>Accès du support ZahDigit</strong> ({props.support.agentName}) — espace de{" "}
              {props.support.targetName} ({props.support.roleLabel}), <strong>consultation seule</strong> jusqu&apos;à{" "}
              {props.support.until}. La salle voit cet accès dans son historique.
            </p>
            <form action={endSupportAccessAction}>
              <button type="submit" className="rounded-md border border-destructive/60 px-3 py-1 text-xs font-medium hover:bg-destructive/10">
                Quitter l&apos;accès
              </button>
            </form>
          </div>
        )}
        {props.alert && (
          <div role="alert" className="border-b border-amber-500/50 bg-amber-500/10 px-4 py-2 text-sm md:px-8">
            {props.alert.message}{" "}
            {props.alert.href && (
              <Link href={props.alert.href} className="font-medium underline">
                Régler maintenant
              </Link>
            )}
          </div>
        )}
        <main className="flex-1 px-4 py-6 md:px-8">{props.children}</main>
      </div>
    </div>
  );
}

export function ShellSkeleton() {
  return (
    <div className="flex min-h-screen flex-1 flex-col md:block md:h-screen md:min-h-0 md:overflow-hidden" aria-busy="true">
      <div className="h-16 bg-sidebar md:fixed md:inset-y-0 md:left-0 md:h-screen md:w-64" />
      <div className="flex-1 animate-pulse p-8 md:ml-64 md:h-screen md:overflow-y-auto">
        <div className="h-6 w-48 rounded bg-muted" />
        <div className="mt-6 h-32 rounded-xl bg-muted" />
      </div>
    </div>
  );
}
