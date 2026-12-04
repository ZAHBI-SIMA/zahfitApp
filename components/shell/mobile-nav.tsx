"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { ICONS, isActivePath } from "@/components/shell/nav-links";
import { cn } from "@/lib/utils";

/** Menu latéral en tiroir, pour les écrans trop étroits pour la barre fixe (< 1024 px). */
export function MobileDrawer({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState({ open: false, pathname });
  // Changer de page referme le tiroir, y compris avec le bouton « retour ».
  if (state.pathname !== pathname) setState({ open: false, pathname });
  const setOpen = (open: boolean) => setState({ open, pathname });

  // Tablette pivotée en paysage : la barre fixe revient, le tiroir doit se fermer.
  useEffect(() => {
    if (!state.open) return;
    const wide = window.matchMedia("(min-width: 64rem)");
    const close = () => {
      if (wide.matches) setState((s) => ({ ...s, open: false }));
    };
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, [state.open]);

  return (
    <Dialog.Root open={state.open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label="Ouvrir le menu"
        className="-ml-2 grid size-11 shrink-0 place-items-center rounded-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        {/* `tenant-theme` : le tiroir est rendu hors du cadre, il doit reprendre les couleurs de la salle. */}
        <Dialog.Popup
          onClick={(e) => {
            // Toucher le lien de la page déjà affichée ne change pas l'adresse : on ferme ici.
            if ((e.target as Element).closest("a")) setOpen(false);
          }}
          className="tenant-theme fixed inset-y-0 left-0 z-50 flex w-[min(19rem,85vw)] flex-col gap-6 overflow-y-auto overscroll-contain bg-sidebar p-4 text-sidebar-foreground shadow-2xl transition-transform duration-200 ease-out data-ending-style:-translate-x-full data-starting-style:-translate-x-full"
        >
          <Dialog.Title className="sr-only">Menu</Dialog.Title>
          <Dialog.Close
            aria-label="Fermer le menu"
            className="absolute right-2 top-2 grid size-11 place-items-center rounded-lg hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <X className="size-5" aria-hidden />
          </Dialog.Close>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Barre d'onglets en bas de l'écran : les pages les plus utilisées, à portée du pouce. */
export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Raccourcis"
      className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t bg-background/95 backdrop-blur lg:hidden"
    >
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = isActivePath(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active ? "font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            {active && <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-brand" aria-hidden />}
            <Icon className="size-5" aria-hidden />
            <span className="max-w-full truncate">{item.shortLabel ?? item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
