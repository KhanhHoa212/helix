import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Clock,
  FileCheck,
  ListChecks,
  Search,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  StatusBadge,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { Assignment } from "@/features/assignments/types";

type FilterTab = "all" | "pending" | "submitted" | "graded";

export default function AssignmentListPage() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [pageNumber, setPageNumber] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;

  const resource = useApiResource(
    (signal) =>
      assignmentsApi.list(
        {
          pageNumber,
          pageSize,
          search: searchTerm,
          submissionState: activeTab,
        },
        { signal },
      ),
    [pageNumber, pageSize, searchTerm, activeTab],
  );

  const assignments = pageItems<Assignment>(resource.data);

  const allCount = resource.data?.counts?.all ?? 0;
  const pendingCount = resource.data?.counts?.pending ?? 0;
  const submittedCount = resource.data?.counts?.submitted ?? 0;
  const gradedCount = resource.data?.counts?.graded ?? 0;
  const totalFiltered = resource.data?.totalCount ?? 0;
  const totalPages = pageCount(resource.data);
  const paginatedItems = assignments;
  if (resource.data && pageNumber > totalPages) setPageNumber(totalPages);

  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: "Assignment & Class",
      render: (row) => {
        const isPastDue = row.isPastDue;
        const isSubmitted =
          row.currentSubmission &&
          row.currentSubmission.status !== "NotSubmitted";
        return (
          <div className="grid gap-1 py-1">
            <strong className="text-sm font-bold text-ink">{row.title}</strong>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>{row.className}</span>
              <span>·</span>
              <span
                className={
                  isPastDue && !isSubmitted ? "text-red-600 font-medium" : ""
                }
              >
                Due: {new Date(row.deadline).toLocaleDateString()}
              </span>
            </div>
          </div>
        );
      },
    },
    {
      key: "skillAreaName",
      label: "Skill Area",
      render: (row) => (
        <span className="text-xs font-semibold text-ink-muted">
          {row.skillAreaName || "General English"}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => {
        const isPastDue = row.isPastDue;
        const sub = row.currentSubmission;
        if (sub && sub.status !== "NotSubmitted") {
          return <StatusBadge status={sub.status} />;
        }
        if (isPastDue) {
          return (
            <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">
              <AlertTriangle size={12} /> Overdue
            </span>
          );
        }
        return <StatusBadge status={row.status || "Published"} />;
      },
    },
    {
      key: "evaluation",
      label: "Score",
      render: (row) => {
        const grade = row.currentSubmission?.currentGrade;
        if (grade && row.currentSubmission?.status === "Returned") {
          return (
            <span className="text-xs font-extrabold text-brand-900">
              {grade.score}{" "}
              <span className="font-normal text-ink-subtle">
                / {row.maxScore}
              </span>
            </span>
          );
        }
        return <span className="text-xs text-ink-subtle italic">—</span>;
      },
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          icon={ArrowRight}
          onClick={() =>
            navigate(
              `/student/assignments/${row.id}${row.hasInteractiveExercise ? "/exercise" : ""}`,
            )
          }
        >
          {row.currentSubmission?.status === "Returned" ? "Review" : "Open"}
        </Button>
      ),
    },
  ];

  return (
    <main className="grid min-w-0 grid-cols-1 gap-6">
      <PageHeader
        eyebrow="STUDENT · COURSEWORK"
        title="Assignments & tasks"
        description="Track deadlines, submit your exercises, and review mentor feedback."
      />

      <div
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        aria-label="Assignment summary"
      >
        {[
          { label: "Total assigned", count: allCount, icon: ListChecks },
          { label: "Needs submission", count: pendingCount, icon: Clock },
          {
            label: "Submitted / review",
            count: submittedCount,
            icon: FileCheck,
          },
          { label: "Graded & feedback", count: gradedCount, icon: Award },
        ].map(({ label, count, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 shadow-xs sm:p-4"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
              <Icon size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="text-xs font-semibold text-ink-muted">
                {label}
              </span>
              <p className="text-xl font-extrabold text-ink">{count}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Tabs and Search Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#f1f5f7] rounded-lg">
          <button
            type="button"
            onClick={() => {
              setActiveTab("all");
              setPageNumber(1);
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "all"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            All ({resource.data?.counts?.all ?? 0})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("pending");
              setPageNumber(1);
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "pending"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("submitted");
              setPageNumber(1);
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "submitted"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Submitted ({submittedCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("graded");
              setPageNumber(1);
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "graded"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Graded ({gradedCount})
          </button>
        </div>

        <div className="relative sm:w-72">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle"
          />
          <input
            type="text"
            className={filterControlClassName}
            style={{ paddingLeft: "34px" }}
            placeholder="Search assignments or classes..."
            maxLength={200}
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPageNumber(1);
            }}
          />
        </div>
      </div>

      {/* Main Content Area */}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : paginatedItems.length > 0 ? (
        <div className="space-y-4">
          <DataTable
            rows={paginatedItems}
            columns={columns}
            emptyTitle="No assignments found"
          />
          <Pagination
            page={pageNumber}
            totalPages={totalPages}
            totalCount={totalFiltered}
            pageSize={pageSize}
            onChange={(newPage) => setPageNumber(newPage)}
          />
        </div>
      ) : (
        <EmptyState
          title={
            searchTerm
              ? "No assignments found"
              : assignments.length === 0
              ? "No assignments available yet"
              : activeTab === "pending"
              ? "All caught up on pending work!"
              : "No assignments found in this category"
          }
          description={
            searchTerm
              ? "No assignments matched your search query."
              : assignments.length === 0
              ? "Once your mentor assigns homework or class projects, they will be listed here with deadlines and instructions."
              : activeTab === "pending"
                ? "Hooray! You don't have any pending assignments right now."
                : "No assignments currently match the selected filter category."
          }
          action={
            searchTerm ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchTerm("");
                  setPageNumber(1);
                }}
              >
                Clear search
              </Button>
            ) : assignments.length === 0 ? (
              <div className="flex flex-wrap justify-center gap-3 mt-2">
                <Button
                  variant="primary"
                  onClick={() => navigate("/student/courses")}
                >
                  Explore curriculum courses
                </Button>
                <Button
                  variant="light"
                  onClick={() => navigate("/student/learning-profile")}
                >
                  Review learning profile
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                onClick={() => navigate("/student/courses")}
              >
                Explore courses
              </Button>
            )
          }
        />
      )}
    </main>
  );
}
