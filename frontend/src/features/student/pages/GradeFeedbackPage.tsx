import React from "react";
import { useParams } from "react-router-dom";
import { InlineNotice, PageHeader, Section } from "@/components/ui";
import {
  ErrorState,
  SkeletonState,
  UnavailableState,
} from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
export default function GradeFeedbackPage() {
  const { assignmentId } = useParams();
  const resource = useApiResource(
    async (signal) => {
      const page = await assignmentsApi.list(
        { pageNumber: 1, pageSize: 100 },
        { signal },
      );
      return (
        pageItems(page).find(
          (item) => String(item.id) === String(assignmentId),
        ) || null
      );
    },
    [assignmentId],
  );
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const assignment = resource.data;
  const grade = assignment?.currentSubmission?.currentGrade;
  const submission = assignment?.currentSubmission;
  if (!assignment || !submission || !grade || submission.status !== "Returned")
    return (
      <UnavailableState
        title="Grade is not available"
        description="A grade and feedback appear after the mentor returns the result."
      />
    );
  return (
    <>
      <PageHeader
        eyebrow="STUDENT · RESULT"
        title={assignment.title}
        description={assignment.className}
      />
      <Section title={`Score: ${grade.score}/${assignment.maxScore}`}>
        <InlineNotice tone="success" title="Mentor feedback">
          {grade.feedback}
        </InlineNotice>
      </Section>
    </>
  );
}
