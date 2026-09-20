import React from "react";
import { PageHeader } from "@/components/ui";
import { UnavailableState } from "@/components/common/AsyncStates";
export default function NotificationCenterPage() {
  return (
    <>
      <PageHeader
        eyebrow="ACCOUNT"
        title="Notifications"
        description="Notifications will appear after a structured server endpoint is available."
      />
      <UnavailableState
        title="Notifications are unavailable"
        description="The current endpoint is a placeholder and does not return notification records."
      />
    </>
  );
}
