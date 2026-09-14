import React from "react";
import { PageHeader } from "../../components/UI";
import { UnavailableState } from "../../components/AsyncStates";
export default function ExperienceHubPage({ mode = "experience" }) {
  return (
    <>
      <PageHeader
        eyebrow="HELIX"
        title="Feature unavailable"
        description="This screen is intentionally disabled because no server workflow is available."
      />
      <UnavailableState
        title={`${mode === "meet" ? "Meeting workspace" : "Experience"} is unavailable`}
      />
    </>
  );
}
