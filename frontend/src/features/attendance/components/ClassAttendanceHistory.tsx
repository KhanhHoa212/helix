import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button, Field, fieldControlClassName } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { pageCount, useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation, getLanguage } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { vietnamDate } from "@/shared/utils/vietnamTime";
import { downloadFile } from "@/shared/utils/downloadFile";

export function ClassAttendanceHistory({
  classId,
  student,
  onClearStudent,
}: {
  classId: number;
  student?: { id: number; name: string } | null;
  onClearStudent?: () => void;
}) {
  const { t } = useTranslation();
  const [from, setFrom] = useState(() =>
    vietnamDate(new Date(Date.now() - 90 * 86400000)),
  );
  const [to, setTo] = useState(() => vietnamDate());
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [params, setParams] = useSearchParams();
  const rawExportId = params.get("exportId") ?? "";
  const jobId =
    /^\d+$/.test(rawExportId) &&
    Number.isSafeInteger(Number(rawExportId)) &&
    Number(rawExportId) > 0
      ? Number(rawExportId)
      : null;
  const request = useRef<{ signature: string; key: string } | null>(null);
  const lock = useRef(false);
  const valid = !!from && !!to && from <= to;
  const resource = useApiResource(
    (signal) =>
      attendanceApi.history(
        classId,
        {
          fromDate: from,
          toDate: to,
          studentId: student?.id,
          search: search.trim() || undefined,
          pageNumber: page,
          pageSize: 10,
        },
        { signal },
      ),
    [classId, from, to, student?.id, search, page],
    { enabled: valid },
  );
  const job = useQuery({
    queryKey: ["attendance-export", jobId],
    enabled: jobId !== null,
    queryFn: ({ signal }) => attendanceApi.exportStatus(jobId!, { signal }),
    refetchInterval: (query) =>
      query.state.data?.status === "Queued" ||
      query.state.data?.status === "Processing"
        ? 1500
        : false,
  });
  const pending =
    !!jobId &&
    !job.isError &&
    (job.isPending ||
      (job.data?.classId === classId &&
        ["Queued", "Processing"].includes(job.data.status)));
  async function create() {
    if (lock.current || !valid || pending) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const filters = {
      fromDate: from,
      toDate: to,
      studentId: student?.id,
      search: search.trim() || undefined,
      language: getLanguage(),
    };
    const signature = JSON.stringify(filters);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    try {
      const result = await attendanceApi.requestExport(classId, {
        ...filters,
        requestKey: request.current.key,
      });
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set("exportId", String(result.id));
          return next;
        },
        { replace: true },
      );
      request.current = null;
    } catch (failure) {
      setError(getErrorMessage(normalizeApiError(failure)));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function download() {
    if (!job.data || job.data.classId !== classId || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const { url } = await attendanceApi.exportDownload(job.data.id);
      await downloadFile(url, `attendance-${classId}.csv`);
    } catch (failure) {
      setError(getErrorMessage(normalizeApiError(failure)));
      void job.refetch();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      className="space-y-4 rounded-xl border border-line bg-surface p-4"
      aria-label={t("attendanceHistory:title")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink">
            {t("attendanceHistory:title")}
          </h3>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            {t("attendanceHistory:basis")}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || pending || !valid}
          onClick={() => void create()}
        >
          {t("attendanceHistory:requestExport")}
        </Button>
      </div>
      {student && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <strong className="break-words text-ink">{student.name}</strong>
          <Button size="sm" variant="ghost" onClick={onClearStudent}>
            {t("attendanceHistory:allStudents")}
          </Button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("attendanceHistory:from")}>
          <input
            type="date"
            className={fieldControlClassName}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field label={t("attendanceHistory:to")}>
          <input
            type="date"
            className={fieldControlClassName}
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field label={t("attendanceHistory:search")}>
          <input
            type="search"
            maxLength={100}
            className={fieldControlClassName}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>
      </div>
      {!valid ? (
        <p role="alert" className="text-sm text-[var(--red-700)]">
          {t("attendanceHistory:invalidRange")}
        </p>
      ) : resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : !resource.data?.items.length ? (
        <p className="text-sm text-ink-muted">{t("attendanceHistory:empty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {resource.data.items.map((row) => (
            <li key={row.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <strong className="min-w-0 break-words text-sm text-ink">
                  {row.studentName}
                </strong>
                <span className="text-xs text-ink-muted">
                  {t(
                    (
                      {
                        Present: "common:status.present",
                        Absent: "common:status.absent",
                        Late: "common:status.late",
                        Excused: "common:status.excused",
                      } as const
                    )[row.status],
                  )}
                </span>
              </div>
              <Link
                className="inline-flex text-sm font-medium text-brand-800 hover:underline"
                to={`/mentor/classes/${classId}/sessions/${row.sessionId}?view=session&tab=attendance`}
              >
                {formatDate(row.sessionDate)} · {row.startTime.slice(0, 5)}–
                {row.endTime.slice(0, 5)}
              </Link>
              {row.note && (
                <p className="whitespace-pre-wrap break-words text-sm text-ink-muted [overflow-wrap:anywhere]">
                  {row.note}
                </p>
              )}
              {row.recordedAt && (
                <p className="text-xs text-ink-muted">
                  {t("attendanceHistory:recorded", {
                    name: row.recordedBy || "—",
                    time: formatDateTime(row.recordedAt),
                  })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {valid && !resource.error && (
        <Pagination
          page={page}
          totalPages={pageCount(resource.data)}
          totalCount={resource.data?.totalCount}
          pageSize={10}
          onChange={setPage}
        />
      )}
      {jobId !== null && (
        <div
          className="space-y-2 rounded-lg border border-line bg-surface-muted p-3"
          aria-live="polite"
        >
          {job.error ? (
            <ErrorState
              error={normalizeApiError(job.error)}
              onRetry={() => void job.refetch()}
            />
          ) : job.data && job.data.classId !== classId ? (
            <p role="alert" className="text-sm text-[var(--red-700)]">
              {t("attendanceHistory:wrongClass")}
            </p>
          ) : job.data ? (
            <>
              <p className="text-sm text-ink">
                {t(
                  job.data.isExpired
                    ? "attendanceHistory:expired"
                    : `attendanceHistory:export${job.data.status}`,
                )}
              </p>
              <p className="text-xs text-ink-muted">
                {formatDate(job.data.fromDate)}–{formatDate(job.data.toDate)}
                {job.data.search && <> · {job.data.search}</>}
                {job.data.studentId && (
                  <>
                    {" "}
                    ·{" "}
                    {t("attendanceHistory:studentNumber", {
                      id: job.data.studentId,
                    })}
                  </>
                )}
              </p>
              {job.data.status === "Failed" && (
                <p className="text-xs text-ink-muted">
                  {t("attendanceHistory:exportFailure")}
                </p>
              )}
              {job.data.status === "Ready" && !job.data.isExpired && (
                <>
                  <p className="text-xs text-ink-muted">
                    {t("attendanceHistory:fileReady", {
                      count: job.data.rowCount ?? 0,
                      time: formatDateTime(job.data.expiresAt),
                    })}
                  </p>
                  <Button
                    size="sm"
                    icon={Download}
                    disabled={busy}
                    onClick={() => void download()}
                  >
                    {t("attendanceHistory:download")}
                  </Button>
                </>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              {t("attendanceHistory:exportQueued")}
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--red-700)]">
          {error}
        </p>
      )}
    </section>
  );
}
