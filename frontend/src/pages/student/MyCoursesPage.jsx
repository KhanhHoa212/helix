import React from "react";
import { PageHeader } from "../../components/UI";
import { UnavailableState } from "../../components/AsyncStates";
export default function MyCoursesPage() {
  return (
    <>
      <PageHeader
        eyebrow="STUDENT"
        title="My courses"
        description="Only verified enrollment data can be displayed here."
      />
      <UnavailableState
        title="Enrolled courses are unavailable"
        description="The current enrollment endpoint does not return structured enrollment records, so HELIX cannot safely determine this student's courses."
      />
    </>
  );
}
