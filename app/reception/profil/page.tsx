import type { Metadata } from "next";
import { AccountProfile } from "@/components/shell/account-profile";
import { requireSpace } from "@/lib/session";
import { SPACE_LABELS } from "@/lib/rbac/spaces";

export const metadata: Metadata = { title: "Mon profil" };

export default async function ReceptionProfilePage() {
  const ctx = await requireSpace("reception");
  return (
    <AccountProfile
      name={ctx.user.name}
      email={ctx.user.email}
      spaceLabel={SPACE_LABELS.reception}
      tenantName={ctx.tenant.name}
      twoFactorEnabled={ctx.user.twoFactorEnabled}
    />
  );
}
