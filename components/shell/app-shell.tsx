import Link from "next/link";
import type { ReactNode } from "react";
import { UserRound } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { SPACE_LABELS, type Space } from "@/lib/rbac/spaces";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/shell/logo";
import { BottomNav, MobileDrawer } from "@/components/shell/mobile-nav";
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

/** Espaces utilisés surtout au téléphone : ils ont en plus une barre d'onglets en bas. */
const BOTTOM_NAV_SPACES: Space[] = ["member", "coach"];

export function AppShell(props: AppShellProps) {
  const brand = props.brand;
  const bottomNav = BOTTOM_NAV_SPACES.includes(props.space);
  // Même contenu dans la barre fixe (grand écran) et dans le tiroir (téléphone, tablette).
  const menu = (
    <>
      <div className="pr-12 lg:pr-0">
        {brand?.logoSrc ? (
          <TenantLogoImage src={brand.logoSrc} name={brand.tenantName} />
        ) : (
          <Logo className="text-sidebar-foreground" />
        )}
        <p className="mt-3 text-xs uppercase tracking-wider opacity-70">{SPACE_LABELS[props.space]}</p>
        {brand && <p className="mt-1 truncate text-sm font-medium">{brand.tenantName}</p>}
      </div>
      <nav aria-label="Navigation principale" className="flex-1">
        <NavLinks items={props.nav} />
      </nav>
      <div className="border-t border-sidebar-border pt-4">
        <SignOutButton className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" />
      </div>
    </>
  );
  return (
    <div className="tenant-theme flex min-h-dvh flex-1 flex-col lg:block lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      {brand && <TenantThemeStyle colors={brand.colors} />}
      <aside className="hidden bg-sidebar p-4 text-sidebar-foreground lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-64 lg:flex-col lg:gap-6 lg:overflow-y-auto">
        {menu}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:ml-64 lg:h-dvh lg:min-h-0 lg:overflow-y-auto">
        <header className="sticky top-0 z-30 flex items-center gap-1 border-b bg-background/95 px-4 py-2 backdrop-blur sm:gap-2 md:px-8 lg:py-3">
          <MobileDrawer>{menu}</MobileDrawer>
          <div className="mr-auto min-w-0">
            <p className="truncate text-sm font-semibold lg:hidden">{brand?.tenantName ?? "ZAHFIT"}</p>
            <p className="truncate text-xs text-muted-foreground lg:text-sm lg:font-medium lg:text-foreground">
              {SPACE_LABELS[props.space]}
            </p>
          </div>
          <ThemeToggle />
          <NotificationLink href={NOTIFICATIONS_HREF[props.space]} unreadCount={props.unreadNotifications} />
          <Link
            href={PROFILE_HREF[props.space]}
            aria-label="Mon profil"
            className="inline-flex min-w-0 shrink-0 items-center justify-center gap-2 rounded-lg px-1.5 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11 sm:px-2"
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
        <main className={cn("mx-auto w-full min-w-0 max-w-[96rem] flex-1 px-4 py-6 md:px-8", bottomNav && "pb-24 lg:pb-6")}>
          {props.children}
        </main>
      </div>
      {bottomNav && <BottomNav items={props.nav.slice(0, 4)} />}
    </div>
  );
}

export function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:block lg:h-dvh lg:min-h-0 lg:overflow-hidden" aria-busy="true">
      <div className="h-15 border-b lg:fixed lg:inset-y-0 lg:left-0 lg:h-dvh lg:w-64 lg:border-0 lg:bg-sidebar" />
      <div className="flex-1 animate-pulse px-4 py-6 md:px-8 lg:ml-64 lg:h-dvh lg:overflow-y-auto">
        <div className="h-6 w-48 rounded bg-muted" />
        <div className="mt-6 h-32 rounded-xl bg-muted" />
      </div>
    </div>
  );
}
