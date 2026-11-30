"use server";

import { ok, toFormState } from "@/lib/actions";
import { withPlatform, withTenant } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { getTenantContext, isSuperAdmin, requireUser } from "@/lib/session";
import { markAllRead } from "@/modules/notifications/notifications.service";
import type { FormState } from "@/lib/validation";

export async function markAllNotificationsReadAction(): Promise<FormState> {
  try {
    const user = await requireUser();
    const ctx = await getTenantContext();
    if (isSuperAdmin(user)) {
      await withPlatform(user.id, (tx) => markAllRead(tx, user.id));
    } else if (ctx) {
      await withTenant(ctx.tenant.id, user.id, (tx) => markAllRead(tx, user.id));
    } else {
      throw new BusinessError("Aucun espace associé à ce compte.");
    }
    return ok("Notifications marquées comme lues.");
  } catch (error) {
    return toFormState(error);
  }
}
