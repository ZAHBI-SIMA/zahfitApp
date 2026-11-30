import type { Metadata } from "next";
import { AccountProfile } from "@/components/shell/account-profile";
import { requireSuperAdmin } from "@/lib/session";
import { SPACE_LABELS } from "@/lib/rbac/spaces";

export const metadata: Metadata = { title: "Mon profil" };

export default async function SuperAdminProfilePage() {
  const user = await requireSuperAdmin();
  return (
    <AccountProfile
      name={user.name}
      email={user.email}
      spaceLabel={SPACE_LABELS["super-admin"]}
      twoFactorEnabled={user.twoFactorEnabled}
    />
  );
}
