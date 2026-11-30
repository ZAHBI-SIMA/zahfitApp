import Link from "next/link";
import { MarkAllReadButton } from "@/components/notifications/mark-all-read-button";
import { PageHeader } from "@/components/shell/page-header";
import { formatDateTime } from "@/lib/format";
import { withPlatform, withTenant } from "@/lib/db";
import { requireSpace, requireSuperAdmin } from "@/lib/session";
import type { Space } from "@/lib/rbac/spaces";
import { listNotifications, unreadCount } from "@/modules/notifications/notifications.service";
import { cn } from "@/lib/utils";

export async function NotificationCenter({ space }: { space: Space }) {
  let items: Awaited<ReturnType<typeof listNotifications>> = [];
  let unread: number;
  let canMarkAsRead = true;

  if (space === "super-admin") {
    const user = await requireSuperAdmin();
    const data = await withPlatform(user.id, async (tx) => ({
      items: await listNotifications(tx, user.id),
      unread: await unreadCount(tx, user.id),
    }));
    items = data.items;
    unread = data.unread;
  } else {
    const ctx = await requireSpace(space);
    const data = await withTenant(ctx.tenant.id, ctx.user.id, async (tx) => ({
      items: await listNotifications(tx, ctx.user.id),
      unread: await unreadCount(tx, ctx.user.id),
    }));
    items = data.items;
    unread = data.unread;
    canMarkAsRead = !ctx.supportAccess;
  }

  return (
    <>
      <PageHeader title="Notifications" description={unread ? `${unread} non lue(s)` : "Tout est lu"}>
        {unread > 0 && canMarkAsRead && <MarkAllReadButton />}
      </PageHeader>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Aucune notification.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((notification) => (
            <li
              key={notification.id}
              className={cn(
                "rounded-xl border bg-card p-4 text-sm",
                !notification.readAt && "border-brand/50 bg-brand/5",
              )}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">
                  {!notification.readAt && (
                    <span className="mr-2 inline-block size-2 rounded-full bg-brand" aria-label="Non lue" />
                  )}
                  {notification.title}
                </p>
                <span className="text-xs text-muted-foreground">{formatDateTime(notification.createdAt)}</span>
              </div>
              <p className="mt-1 text-muted-foreground">{notification.body}</p>
              {notification.link && (
                <Link href={notification.link} className="mt-1 inline-block text-xs text-brand hover:underline">
                  Voir
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
