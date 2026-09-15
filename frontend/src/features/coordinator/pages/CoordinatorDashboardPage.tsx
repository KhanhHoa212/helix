import React from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, Plus } from "lucide-react";
import { Button, MetricStrip, PageHeader, Section } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
export default function CoordinatorDashboardPage() {
  const navigate = useNavigate();
  const resource = useApiResource(async (signal) => {
    const [programs, courses, classes, sessions] = await Promise.all([
      programsApi.list({ pageNumber: 1, pageSize: 1 }, { signal }),
      coursesApi.list({ pageNumber: 1, pageSize: 1 }, { signal }),
      classesApi.list({ pageNumber: 1, pageSize: 1 }, { signal }),
      sessionsApi.list(
        { status: "Upcoming", pageNumber: 1, pageSize: 1 },
        { signal },
      ),
    ]);
    return {
      programs: programs.totalCount ?? 0,
      courses: courses.totalCount ?? 0,
      classes: classes.totalCount ?? 0,
      sessions: sessions.totalCount ?? 0,
    };
  }, []);
  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR WORKSPACE"
        title="Academic operations"
        description="Live program, course, class, and session totals."
        actions={
          <Button icon={Plus} onClick={() => navigate("/coordinator/sessions")}>
            Create session
          </Button>
        }
      />
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : resource.data ? (
        <>
          <MetricStrip
            items={[
              { label: "Programs", value: resource.data.programs },
              { label: "Courses", value: resource.data.courses },
              { label: "Classes", value: resource.data.classes },
              { label: "Upcoming sessions", value: resource.data.sessions },
            ]}
          />
          <Section
            title="Session Management"
            description="Create, assign, reschedule, and cancel concrete sessions."
          >
            <Button
              icon={CalendarDays}
              onClick={() => navigate("/coordinator/sessions")}
            >
              Open sessions
            </Button>
          </Section>
        </>
      ) : null}
    </>
  );
}
