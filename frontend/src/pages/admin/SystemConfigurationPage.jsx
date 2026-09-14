import React from "react";
import { PageHeader } from "../../components/UI";
import { UnavailableState } from "../../components/AsyncStates";
export default function SystemConfigurationPage() {
  return (
    <>
      <PageHeader
        eyebrow="ADMIN"
        title="System configuration"
        description="Configuration changes require a supported server endpoint."
      />
      <UnavailableState
        title="System configuration is unavailable"
        description="No configuration mutation endpoint is currently provided."
      />
    </>
  );
}
