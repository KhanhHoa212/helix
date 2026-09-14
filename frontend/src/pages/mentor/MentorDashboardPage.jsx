import React from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { Button, MetricStrip, PageHeader, Section } from "../../components/UI";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { classesApi } from "../../features/coordinator/api/classesApi";
import { sessionsApi } from "../../features/sessions/api/sessionsApi";
import { assignmentsApi } from "../../features/assignments/api/assignmentsApi";
import { useAuth } from "../../features/auth/AuthContext";
import { useApiResource } from "../../shared/hooks/useApiResource";
export default function MentorDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const resource = useApiResource(
    async (signal) => {
      const [classes, sessions, assignments] = await Promise.all([
        classesApi.list(
          { mentorId: user.id, pageNumber: 1, pageSize: 1 },
          { signal },
        ),
        sessionsApi.list(
          { status: "Upcoming", pageNumber: 1, pageSize: 1 },
          { signal },
        ),
        assignmentsApi.list(
          { status: "Published", pageNumber: 1, pageSize: 1 },
          { signal },
        ),
      ]);
      return {
        classes: classes.totalCount ?? 0,
        sessions: sessions.totalCount ?? 0,
        assignments: assignments.totalCount ?? 0,
      };
    },
    [user.id],
  );
  return (
    <>
      <PageHeader
        eyebrow="MENTOR WORKSPACE"
        title="Teaching overview"
        description="Metrics reflect your server-authorized classes and learning work."
      />
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <>
          <MetricStrip
            items={[
              { label: "Assigned classes", value: resource.data.classes },
              { label: "Upcoming sessions", value: resource.data.sessions },
              { label: "Open assignments", value: resource.data.assignments },
            ]}
          />
          <Section
            title="Next action"
            description="Review your session workspace before teaching."
          >
            <Button
              icon={CalendarDays}
              onClick={() => navigate("/mentor/session")}
            >
              Open session workspace
            </Button>
          </Section>
        </>
      )}
    </>
  );
}
