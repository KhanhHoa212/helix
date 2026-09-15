import React, { useState } from "react";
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
import { sessionsApi } from "../../features/sessions/api/sessionsApi";
import { useAuth } from "../../features/auth/AuthContext";
import Pagination from "../../components/Pagination";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "../../shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "../../shared/constants/pagination";
export default function ClassDetailPage() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const resource = useApiResource(
    (signal) => classesApi.get(classId, { signal }),
    [classId],
  );
  const sessions = useApiResource(
    (signal) => sessionsApi.list({ classId, pageNumber, pageSize }, { signal }),
    [classId, pageNumber, pageSize],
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
        {sessions.loading ? (
          <SkeletonState />
        ) : sessions.error ? (
          <ErrorState error={sessions.error} onRetry={sessions.reload} />
        ) : (
          <>
            <DataTable
              rows={pageItems(sessions.data)}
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
                  render: (row) => (
                    <StatusBadge status={row.status || "Unknown"} />
                  ),
                },
              ]}
              emptyTitle="No sessions generated"
            />
            <Pagination
              page={pageNumber}
              totalPages={pageCount(sessions.data)}
              totalCount={sessions.data?.totalCount}
              pageSize={pageSize}
              onChange={setPageNumber}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setPageNumber(1);
              }}
            />
          </>
        )}
      </Section>
    </>
  );
}
