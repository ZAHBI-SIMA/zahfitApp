import type { Metadata } from "next";
import { NotificationCenter } from "@/components/notifications/notification-center";

export const metadata: Metadata = { title: "Notifications" };

export default function SuperAdminNotificationsPage() {
  return <NotificationCenter space="super-admin" />;
}
