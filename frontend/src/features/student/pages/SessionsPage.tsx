import { useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  Button,
  DataTable,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type {
  Session,
  SessionListParams,
  SessionStatus,
} from "@/features/sessions/types";
import type { SessionMaterial } from "@/features/materials/types";
import type { FeedbackMessage } from "@/shared/types/api";
export default function SessionsPage() {
  const [filters, setFilters] = useState<
    SessionListParams & {
      status: SessionStatus | "";
    }
  >({
    status: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [materialSession, setMaterialSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) => sessionsApi.list(filters, { signal }),
    [filters.status, filters.pageNumber, filters.pageSize],
  );
  const sessionMaterials = useApiResource(
    (signal) =>
      materialSession
        ? sessionsApi.materials(materialSession.id, { signal })
        : Promise.resolve([]),
    [materialSession?.id],
  );
  const openMaterial = async (item: SessionMaterial) => {
    try {
      const access = await materialsApi.access(item.material.id);
      window.open(access.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    }
  };
  const columns: DataTableColumn<Session>[] = [
    { key: "sessionDate", label: "Date" },
    { key: "className", label: "Class" },
    { key: "mentorName", label: "Mentor" },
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
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          {row.meetingLink && row.status === "Upcoming" ? (
            <Button
              size="sm"
              variant="ghost"
              icon={ExternalLink}
              onClick={() =>
                window.open(
                  row.meetingLink || undefined,
                  "_blank",
                  "noopener,noreferrer",
                )
              }
            >
              Open meeting
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setMaterialSession(row)}
          >
            View materials
          </Button>
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="STUDENT"
        title="Sessions"
        description="Upcoming and completed learning sessions."
      />
      <Section>
        <select
          className={filterControlClassName}
          aria-label="Filter sessions by status"
          value={filters.status}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              status: event.target.value as SessionStatus | "",
              pageNumber: 1,
            }))
          }
        >
          <option value="">All statuses</option>
          <option>Upcoming</option>
          <option>Done</option>
          <option>Cancelled</option>
        </select>
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <DataTable
              rows={pageItems(resource.data)}
              columns={columns}
              emptyTitle="No sessions found"
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
              pageSize={filters.pageSize}
              onChange={(pageNumber) =>
                setFilters((current) => ({ ...current, pageNumber }))
              }
              onPageSizeChange={(pageSize) =>
                setFilters((current) => ({
                  ...current,
                  pageSize,
                  pageNumber: 1,
                }))
              }
            />
          </>
        )}
      </Section>
      <Modal
        open={Boolean(materialSession)}
        onClose={() => setMaterialSession(null)}
        title="Session materials"
        footer={
          <Button variant="secondary" onClick={() => setMaterialSession(null)}>
            Close
          </Button>
        }
      >
        {sessionMaterials.loading ? (
          <SkeletonState />
        ) : sessionMaterials.error ? (
          <ErrorState
            error={sessionMaterials.error}
            onRetry={sessionMaterials.reload}
          />
        ) : !(sessionMaterials.data || []).length ? (
          <p>No materials are attached to this session.</p>
        ) : (
          <div className="grid gap-2">
            {(sessionMaterials.data ?? []).map((item) => (
              <Button
                key={item.material.id}
                variant="ghost"
                icon={ExternalLink}
                onClick={() => openMaterial(item)}
              >
                {item.material.title}
              </Button>
            ))}
          </div>
        )}
      </Modal>
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
