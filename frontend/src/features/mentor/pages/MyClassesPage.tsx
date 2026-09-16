import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  SearchField,
  Section,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { useAuth } from "@/features/auth/AuthContext";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { ClassRecord } from "@/features/coordinator/types";
export default function MyClassesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const mentorId = user?.id;
  const [filters, setFilters] = useState({
    search: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const resource = useApiResource(
    (signal) => classesApi.list({ ...filters, mentorId }, { signal }),
    [filters.search, filters.pageNumber, filters.pageSize, mentorId],
  );
  const columns: DataTableColumn<ClassRecord>[] = [
    { key: "name", label: "Class" },
    { key: "courseName", label: "Course" },
    {
      key: "enrollment",
      label: "Enrollment",
      render: (row) => `${row.activeEnrollmentsCount}/${row.capacity}`,
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <Button
          size="sm"
          icon={ArrowRight}
          onClick={() => navigate(`/mentor/classes/${row.id}`)}
        >
          Open
        </Button>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="MENTOR"
        title="My classes"
        description="Classes assigned to your account."
      />
      <Section>
        <SearchField
          value={filters.search}
          onChange={(search) =>
            setFilters((current) => ({ ...current, search, pageNumber: 1 }))
          }
          placeholder="Search classes…"
        />
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageItems(resource.data)}
              emptyTitle="No assigned classes"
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
    </>
  );
}
