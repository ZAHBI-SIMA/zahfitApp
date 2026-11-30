import { Suspense, type ReactNode } from "react";
import { can } from "@/lib/rbac/permissions";
import type { Space } from "@/lib/rbac/spaces";
import { NAVIGATION, type NavItem } from "@/lib/navigation";
import { PERMISSION_FEATURE, hasFeature } from "@/modules/saas/features";
import { guardSpace, guardSuperAdmin, type TenantContext } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";
import { AppShell, ShellSkeleton } from "@/components/shell/app-shell";
import { logoUrl } from "@/components/tenants/tenant-brand";
import { unreadCount } from "@/modules/notifications/notifications.service";
import { withPlatform, withTenant } from "@/lib/db";

function filterNavigation(items: NavItem[], ctx: TenantContext): NavItem[] {
  return items.flatMap((item) => {
    if (
      (item.permission && !can(ctx.role, item.permission)) ||
      !hasFeature(ctx.features, item.feature ?? (item.permission ? PERMISSION_FEATURE[item.permission] : undefined))
    ) {
      return [];
    }

    const children = item.children ? filterNavigation(item.children, ctx) : undefined;
    return [{ ...item, children: children?.length ? children : undefined }];
  });
}

/**
 * Cadre commun des 5 espaces. La lecture de session se fait DANS la
 * frontière <Suspense> : avec `cacheComponents`, c'est obligatoire et cela
 * permet d'afficher immédiatement le squelette pendant la vérification.
 */
export function SpaceFrame({ space, children }: { space: Space; children: ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <GuardedShell space={space}>{children}</GuardedShell>
    </Suspense>
  );
}

async function GuardedShell({ space, children }: { space: Space; children: ReactNode }) {
  const shell = await loadShell(space);
  return (
    <AppShell space={space} {...shell}>
      {children}
    </AppShell>
  );
}

/**
 * Données du CADRE (menu, nom, salle, rôle) — cache PRIVÉ, propre à la
 * session : rien n'est conservé côté serveur d'une requête à l'autre, mais
 * le navigateur peut garder ce cadre quelques minutes. C'est ce qui permet à
 * Next d'inclure le cadre dans l'« App Shell » préchargé : la navigation
 * entre les pages d'un espace est alors instantanée (squelette `loading.tsx`).
 *
 * Ce cache ne protège RIEN : chaque page rappelle `requireSpace()` et chaque
 * Server Action `requireActionContext()`, sans cache, à chaque requête. Au
 * pire, un menu reste affiché quelques minutes après un changement de rôle,
 * mais les pages et actions correspondantes sont refusées aussitôt.
 */
async function loadShell(space: Space) {
  "use cache: private";

  if (space === "super-admin") {
    const user = await guardSuperAdmin();
    return {
      nav: NAVIGATION[space],
      userName: user.name,
      unreadNotifications: await withPlatform(user.id, (tx) => unreadCount(tx, user.id)),
    };
  }

  const ctx = await guardSpace(space);
  const brand = await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
    tx.tenant.findUniqueOrThrow({
      where: { id: ctx.tenant.id },
      select: { brandPrimaryColor: true, brandAccentColor: true, logo: { select: { updatedAt: true } } },
    }),
  );
  return {
    brand: {
      tenantName: ctx.tenant.name,
      colors: { primary: brand.brandPrimaryColor, accent: brand.brandAccentColor },
      // La route publique du logo ne sert pas les salles suspendues : repli sur ZAHFIT.
      logoSrc: brand.logo && ctx.tenant.status === "ACTIVE" ? logoUrl(ctx.tenant.slug, brand.logo.updatedAt) : null,
    },
    nav: filterNavigation(NAVIGATION[space], ctx),
    userName: ctx.user.name,
    alert:
      space !== "member" && (ctx.billingStatus === "PAST_DUE" || ctx.billingStatus === "READ_ONLY")
        ? {
            message:
              ctx.billingStatus === "READ_ONLY"
                ? "Espace en lecture seule : une facture ZAHFIT est impayée."
                : "Une facture ZAHFIT est en retard de paiement.",
            href: can(ctx.role, "billing.settings.manage") ? "/admin/facturation" : undefined,
          }
        : undefined,
    unreadNotifications: await withTenant(ctx.tenant.id, ctx.user.id, (tx) => unreadCount(tx, ctx.user.id)),
    support: ctx.supportAccess
      ? {
          agentName: ctx.supportAccess.agent.name,
          targetName: ctx.user.name,
          roleLabel: ROLE_LABELS[ctx.role],
          until: formatDateTime(ctx.supportAccess.expiresAt),
        }
      : undefined,
  };
}
