import React from "react";
import { PageHeader } from "../../components/UI";
import { UnavailableState } from "../../components/AsyncStates";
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
