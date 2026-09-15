import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button, MetricStrip, PageHeader, Section } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
export default function StudentDashboardPage() {
  const navigate = useNavigate();
  const resource = useApiResource(async (signal) => {
    const [upcoming, completed, assignments] = await Promise.all([
      sessionsApi.list(
        { status: "Upcoming", pageNumber: 1, pageSize: 1 },
        { signal },
      ),
      sessionsApi.list(
        { status: "Done", pageNumber: 1, pageSize: 1 },
        { signal },
      ),
      assignmentsApi.list(
        { status: "Published", pageNumber: 1, pageSize: 1 },
        { signal },
      ),
    ]);
    return {
      upcoming: upcoming.totalCount ?? 0,
      completed: completed.totalCount ?? 0,
      assignments: assignments.totalCount ?? 0,
    };
  }, []);
  return (
    <>
      <PageHeader
        eyebrow="STUDENT WORKSPACE"
        title="Learning overview"
        description="Your current sessions and assignments from HELIX."
      />
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : resource.data ? (
        <>
          <MetricStrip
            items={[
              { label: "Upcoming sessions", value: resource.data.upcoming },
              { label: "Completed sessions", value: resource.data.completed },
              { label: "Open assignments", value: resource.data.assignments },
            ]}
          />
          <Section title="Continue learning">
            <Button
              icon={ArrowRight}
              onClick={() => navigate("/student/assignments")}
            >
              View assignments
            </Button>
          </Section>
        </>
      ) : null}
    </>
  );
}
