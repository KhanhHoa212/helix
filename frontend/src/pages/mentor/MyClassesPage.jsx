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
} from "../../components/UI";
import Pagination from "../../components/Pagination";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { classesApi } from "../../features/coordinator/api/classesApi";
import { useAuth } from "../../features/auth/AuthContext";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "../../shared/hooks/useApiResource";
export default function MyClassesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [filters, setFilters] = useState({
    search: "",
    pageNumber: 1,
    pageSize: 20,
  });
  const resource = useApiResource(
    (signal) => classesApi.list({ ...filters, mentorId: user.id }, { signal }),
    [filters.search, filters.pageNumber, user.id],
  );
  const columns = [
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
              pageSize={1000}
              emptyTitle="No assigned classes"
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              onChange={(pageNumber) =>
                setFilters((current) => ({ ...current, pageNumber }))
              }
            />
          </>
        )}
      </Section>
    </>
  );
}
