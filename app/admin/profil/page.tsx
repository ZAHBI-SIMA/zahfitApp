import type { Metadata } from "next";
import { AccountProfile } from "@/components/shell/account-profile";
import { requireSpace } from "@/lib/session";
import { SPACE_LABELS } from "@/lib/rbac/spaces";

export const metadata: Metadata = { title: "Mon profil" };

export default async function AdminProfilePage() {
  const ctx = await requireSpace("admin");
  return (
    <AccountProfile
      name={ctx.user.name}
      email={ctx.user.email}
      spaceLabel={SPACE_LABELS.admin}
      tenantName={ctx.tenant.name}
      twoFactorEnabled={ctx.user.twoFactorEnabled}
    />
  );
}
