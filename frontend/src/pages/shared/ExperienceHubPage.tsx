import { PageHeader } from "@/components/ui";
import { UnavailableState } from "@/components/common/AsyncStates";
export default function ExperienceHubPage({
  mode = "experience",
}: {
  mode?: string;
}) {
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
