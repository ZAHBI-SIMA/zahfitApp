import Link from "next/link";
import { Bell } from "lucide-react";

export function NotificationLink({ href, unreadCount }: { href: string; unreadCount: number }) {
  const label = unreadCount > 0 ? `Notifications, ${unreadCount} non lue(s)` : "Notifications";

  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className="relative grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Bell className="size-4" aria-hidden />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 text-destructive-foreground">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </Link>
  );
}
