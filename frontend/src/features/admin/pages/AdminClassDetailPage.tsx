import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  GraduationCap,
  Mail,
  Search,
  UserRound,
  Users,
} from "lucide-react";
import {
  Badge,
  DataTable,
  PageHeader,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { enrollmentsApi } from "@/features/enrollments/api/enrollmentsApi";
import type {
  ClassEnrollment,
  EnrollmentStatus,
} from "@/features/enrollments/types";
import { adminClassesApi } from "../api/classesApi";

const PAGE_SIZE = 20;

type EnrollmentFilter = "All" | EnrollmentStatus;

export default function AdminClassDetailPage() {
  const { t } = useTranslation("admin");
  const { classId: classIdParam } = useParams<{ classId: string }>();
  const classId = Number(classIdParam);
  const validClassId = Number.isInteger(classId) && classId > 0;

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState<EnrollmentFilter>("Active");

  const detail = useApiResource(
    (signal) => adminClassesApi.get(classId, { signal }),
    [classId],
    {
      queryKey: ["admin-class-detail", classId],
      enabled: validClassId,
    },
  );

  const roster = useApiResource(
    (signal) =>
      enrollmentsApi.getEnrollments(
        {
          classId,
          status:
            statusFilter === "All"
              ? undefined
              : (statusFilter as EnrollmentStatus),
          search: debouncedSearch.trim() || undefined,
          pageNumber: page,
          pageSize: PAGE_SIZE,
        },
        { signal },
      ),
    [classId, page, statusFilter, debouncedSearch],
    {
      queryKey: [
        "admin-class-enrollments",
        classId,
        page,
        statusFilter,
        debouncedSearch.trim(),
      ],
      enabled: validClassId && Boolean(detail.data),
    },
  );

  const columns = useMemo<DataTableColumn<ClassEnrollment>[]>(
    () => [
      {
        key: "studentName",
        label: t("classDetail.colStudent"),
        render: (row) => (
          <div className="space-y-0.5">
            <div className="font-semibold text-ink">{row.studentName}</div>
            <div className="font-mono text-[11px] text-ink-muted">
              {row.studentEmail}
            </div>
          </div>
        ),
      },
      {
        key: "studentPhone",
        label: t("classDetail.colPhone"),
        render: (row) => row.studentPhone || "—",
      },
      {
        key: "status",
        label: t("classDetail.colEnrollmentStatus"),
        align: "center",
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: "studentStatus",
        label: t("classDetail.colAccountStatus"),
        align: "center",
        render: (row) => <StatusBadge status={row.studentStatus} />,
      },
      {
        key: "enrolledAt",
        label: t("classDetail.colEnrolledAt"),
        render: (row) => formatDate(row.enrolledAt),
      },
    ],
    [t],
  );

  if (!validClassId) {
    return (
      <ErrorState
        error={{ message: t("classDetail.invalidId") }}
        onRetry={undefined}
      />
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div>
        <Link
          to="/admin/users"
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>{t("classDetail.backToUsers")}</span>
        </Link>
      </div>

      {detail.loading ? (
        <LoadingState label={t("classDetail.loading")} />
      ) : detail.error || !detail.data ? (
        <ErrorState error={detail.error} onRetry={() => detail.reload()} />
      ) : (
        <>
          <PageHeader
            eyebrow={t("classDetail.eyebrow")}
            title={detail.data.name}
            description={t("classDetail.description")}
            badge={<StatusBadge status={detail.data.status} />}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                <GraduationCap size={15} aria-hidden="true" />
                <span>{t("classDetail.program")}</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-ink">
                {detail.data.programName}
              </p>
              <p className="text-xs text-ink-muted">{detail.data.courseName}</p>
            </div>

            <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                <Users size={15} aria-hidden="true" />
                <span>{t("classDetail.capacity")}</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-ink">
                {t("classDetail.capacityValue", {
                  enrolled: detail.data.activeEnrollmentsCount,
                  capacity: detail.data.capacity,
                })}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-brand-600"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (detail.data.activeEnrollmentsCount /
                          Math.max(1, detail.data.capacity)) *
                          100,
                      ),
                    )}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                <UserRound size={15} aria-hidden="true" />
                <span>{t("classDetail.mentor")}</span>
              </div>
              {detail.data.mentor ? (
                <>
                  <p className="mt-1.5 text-sm font-bold text-ink">
                    {detail.data.mentor.fullName}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {detail.data.mentor.email}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-sm font-bold text-ink-muted">
                  {t("classDetail.noMentor")}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                <CalendarDays size={15} aria-hidden="true" />
                <span>{t("classDetail.deliveryPeriod")}</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-ink">
                {formatDate(detail.data.startDate) || "—"} –{" "}
                {formatDate(detail.data.endDate) || "—"}
              </p>
              {detail.data.schedulePattern && (
                <p className="mt-0.5 truncate text-xs text-ink-muted">
                  {detail.data.schedulePattern}
                </p>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            <div className="flex flex-col gap-3 border-b border-line bg-slate-50/50 p-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  {t("classDetail.rosterTitle")}
                </h2>
                <p className="text-xs text-ink-muted">
                  {t("classDetail.rosterDescription")}
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div>
                  <label
                    htmlFor="admin-class-enrollment-status"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    {t("classDetail.filterStatus")}
                  </label>
                  <select
                    id="admin-class-enrollment-status"
                    value={statusFilter}
                    onChange={(event) => {
                      setStatusFilter(event.target.value as EnrollmentFilter);
                      setPage(1);
                    }}
                    className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
                  >
                    <option value="All">{t("classDetail.statusAll")}</option>
                    <option value="Active">
                      {t("classDetail.statusActive")}
                    </option>
                    <option value="Transferred">
                      {t("classDetail.statusTransferred")}
                    </option>
                    <option value="Dropped">
                      {t("classDetail.statusDropped")}
                    </option>
                  </select>
                </div>

                <div className="relative sm:w-72">
                  <label
                    htmlFor="admin-class-enrollment-search"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    {t("classDetail.searchLabel")}
                  </label>
                  <Search
                    size={14}
                    className="absolute bottom-2.5 left-2.5 text-ink-muted"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-class-enrollment-search"
                    type="search"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                    placeholder={t("classDetail.searchPlaceholder")}
                    className="h-9 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {roster.loading ? (
              <div className="p-4">
                <LoadingState label={t("classDetail.rosterLoading")} />
              </div>
            ) : roster.error ? (
              <div className="p-4">
                <ErrorState
                  error={roster.error}
                  onRetry={() => roster.reload()}
                />
              </div>
            ) : (
              <>
                <DataTable
                  columns={columns}
                  rows={roster.data?.items ?? []}
                  rowKey="id"
                  emptyTitle={t("classDetail.emptyTitle")}
                  emptyText={t("classDetail.emptyDescription")}
                />
                <Pagination
                  page={page}
                  totalPages={roster.data?.totalPages ?? 1}
                  totalCount={roster.data?.totalCount ?? 0}
                  pageSize={PAGE_SIZE}
                  onChange={setPage}
                />
              </>
            )}
          </div>

          {roster.data && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
              <Badge tone="info">
                {t("classDetail.rosterCount", {
                  count: roster.data.totalCount,
                })}
              </Badge>
              <span className="inline-flex items-center gap-1.5">
                <Mail size={13} aria-hidden="true" />
                {t("classDetail.rosterHint")}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
