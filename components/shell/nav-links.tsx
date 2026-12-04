"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bell,
  Building2,
  CalendarDays,
  ChartColumn,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  LifeBuoy,
  QrCode,
  Settings,
  ShieldCheck,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { IconName, NavItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export const ICONS: Record<IconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  building: Building2,
  users: Users,
  card: CreditCard,
  wallet: Wallet,
  qr: QrCode,
  calendar: CalendarDays,
  chart: ChartColumn,
  settings: Settings,
  shield: ShieldCheck,
  user: User,
  bell: Bell,
  help: LifeBuoy,
};

/** Actif aussi sur les sous-pages, sauf pour la racine d'un espace. */
export function isActivePath(pathname: string, href: string) {
  const isSpaceRoot = href.split("/").length === 2;
  return isSpaceRoot ? pathname === href : pathname.startsWith(href);
}

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <NavEntry key={item.href} item={item} pathname={pathname} />
      ))}
    </ul>
  );
}

function NavEntry({ item, pathname }: { item: NavItem; pathname: string }) {
  const Icon = ICONS[item.icon];
  const active = isActivePath(pathname, item.href);
  const [openState, setOpenState] = useState<{ pathname: string; expanded: boolean } | null>(null);
  const expanded = openState?.pathname === pathname ? openState.expanded : active;
  const base = "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors pointer-coarse:min-h-11";
  const activeStyles = active
    ? "bg-sidebar-primary text-sidebar-primary-foreground"
    : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
  const children = item.children?.length ? item.children : undefined;

  if (item.plannedSprint) {
    return (
      <li>
        <span
          aria-disabled
          className={cn(base, "cursor-not-allowed opacity-45")}
          title={`Disponible au Sprint ${item.plannedSprint}`}
        >
          <Icon className="size-4" aria-hidden />
          <span className="flex-1">{item.label}</span>
          <span className="text-[10px] uppercase tracking-wide">S{item.plannedSprint}</span>
        </span>
      </li>
    );
  }

  return (
    <li>
      <div className="flex items-center gap-1">
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={cn(base, "min-w-0 flex-1", activeStyles)}
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{item.label}</span>
        </Link>
        {children && (
          <button
            type="button"
            aria-label={`${expanded ? "Réduire" : "Développer"} ${item.label}`}
            aria-expanded={expanded}
            onClick={() => setOpenState({ pathname, expanded: !expanded })}
            className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring pointer-coarse:size-11"
          >
            <ChevronDown className={cn("size-4 transition-transform", expanded && "rotate-180")} aria-hidden />
          </button>
        )}
      </div>
      {children && expanded && (
        <ul className="ml-5 mt-1 flex flex-col gap-1 border-l border-sidebar-border pl-3">
          {children.map((child) => (
            <NavEntry key={child.href} item={child} pathname={pathname} />
          ))}
        </ul>
      )}
    </li>
  );
}
