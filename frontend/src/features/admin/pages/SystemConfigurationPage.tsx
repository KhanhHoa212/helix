import React from "react";
import { PageHeader } from "@/components/ui";
import { UnavailableState } from "@/components/common/AsyncStates";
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
