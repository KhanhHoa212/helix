import React from "react";
import { PageHeader } from "../../components/UI";
import { UnavailableState } from "../../components/AsyncStates";
export default function BulkImportUsersPage() {
  return (
    <>
      <PageHeader
        eyebrow="ADMIN"
        title="Bulk user import"
        description="Import controls are disabled until a server endpoint is available."
      />
      <UnavailableState
        title="Bulk user import is unavailable"
        description="The server does not expose an endpoint for validating or importing user files."
      />
    </>
  );
}
