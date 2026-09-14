import React from "react";
import { PageHeader } from "../../components/UI";
import { UnavailableState } from "../../components/AsyncStates";
export default function EnrollmentPage() {
  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR"
        title="Enrollment"
        description="Enrollment is read-only until the server provides a data contract."
      />
      <UnavailableState
        title="Enrollment data is unavailable"
        description="The current endpoint is a placeholder and does not return enrollment records."
      />
    </>
  );
}
