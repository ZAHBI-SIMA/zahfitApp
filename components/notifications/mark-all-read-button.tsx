"use client";

import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { markAllNotificationsReadAction } from "@/modules/notifications/notifications.actions";

export function MarkAllReadButton() {
  const { pending, onSubmit } = useFormAction(markAllNotificationsReadAction);

  return (
    <form onSubmit={onSubmit}>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Tout marquer comme lu
      </Button>
    </form>
  );
}
