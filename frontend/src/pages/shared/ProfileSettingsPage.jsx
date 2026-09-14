import React from "react";
import { PageHeader } from "../../components/UI";
import { UnavailableState } from "../../components/AsyncStates";
export default function ProfileSettingsPage() {
  return (
    <>
      <PageHeader
        eyebrow="ACCOUNT"
        title="Profile settings"
        description="Account changes require a supported server endpoint."
      />
      <UnavailableState
        title="Profile changes are unavailable"
        description="The server does not currently provide profile or password mutation endpoints."
      />
    </>
  );
}
