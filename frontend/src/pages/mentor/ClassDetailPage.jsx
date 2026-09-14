import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  Section,
  StatusBadge,
} from "../../components/UI";
import {
  ErrorState,
  SkeletonState,
  UnauthorizedState,
} from "../../components/AsyncStates";
import { classesApi } from "../../features/coordinator/api/classesApi";
import { useAuth } from "../../features/auth/AuthContext";
import { useApiResource } from "../../shared/hooks/useApiResource";
export default function ClassDetailPage() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const resource = useApiResource(
    (signal) => classesApi.get(classId, { signal }),
    [classId],
  );
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const item = resource.data;
  if (item.mentor?.id !== user.id) return <UnauthorizedState />;
  return (
    <>
      <PageHeader
        eyebrow="MENTOR · CLASS"
        title={item.name}
        description={`${item.courseName} · ${item.activeEnrollmentsCount}/${item.capacity} enrolled`}
        meta={<StatusBadge status={item.status || "Unknown"} />}
        actions={
          <Button onClick={() => navigate("/mentor/session")}>
            Open session workspace
          </Button>
        }
      />
      <Section title="Sessions">
        <DataTable
          rows={item.sessions || []}
          columns={[
            { key: "sessionDate", label: "Date" },
            {
              key: "time",
              label: "Time",
              render: (row) => `${row.startTime} – ${row.endTime}`,
            },
            {
              key: "status",
              label: "Status",
              render: (row) => <StatusBadge status={row.status || "Unknown"} />,
            },
          ]}
          emptyTitle="No sessions generated"
        />
      </Section>
    </>
  );
}
