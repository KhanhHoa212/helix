import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  Phone,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { Badge, Modal, statusTone } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { hopeAccountStatus } from "../display";
import type { HopeSchoolStudentImport } from "../types";

const reviewLabelKeys = {
  Accepted: "imports:acceptedBadge",
  Rejected: "imports:rejectedBadge",
  Skipped: "imports:skippedBadge",
  Pending: "imports:pendingRowBadge",
  Cancelled: "imports:status.Cancelled",
} as const;

const reviewTone = {
  Accepted: "success",
  Rejected: "danger",
  Skipped: "neutral",
  Pending: "warning",
  Cancelled: "neutral",
} as const;

function ImportResult({ item }: { item: HopeSchoolStudentImport }) {
  return (
    <li className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <Link
          to={`/hope-school-rep/import/history/${item.batchId}`}
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
        >
          {tr("hopeRep:batchId", { id: item.batchId })}
          <ExternalLink size={12} />
        </Link>
        <p className="text-xs text-ink-muted">
          {formatDateTime(item.submittedAt)}
          {item.className ? ` · ${item.className}` : ""}
        </p>
        {item.rejectionReason && item.reviewStatus !== "Accepted" && (
          <p className="mt-0.5 text-xs italic text-rose-700">
            {item.rejectionReason}
          </p>
        )}
      </div>
      <Badge tone={reviewTone[item.reviewStatus]} className="shrink-0">
        {tr(reviewLabelKeys[item.reviewStatus])}
      </Badge>
    </li>
  );
}

/** Everything Hope School may see about one of its students, opened from the Students list. */
export default function StudentDetailModal({
  studentId,
  onClose,
}: {
  studentId: number | null;
  onClose: () => void;
}) {
  useTranslation("hopeRep");
  const query = useQuery({
    queryKey: ["hope-school", "student", studentId],
    queryFn: ({ signal }) => hopeSchoolApi.getStudent(studentId!, signal),
    enabled: studentId !== null,
  });
  const student = query.data;

  return (
    <Modal
      open={studentId !== null}
      onClose={onClose}
      size="lg"
      title={student?.fullName ?? tr("hopeRep:studentDetailTitle")}
      description={tr("hopeRep:studentDetailIntro")}
    >
      {query.isPending && (
        <LoadingState label={tr("hopeRep:loadingStudents")} />
      )}
      {query.isError && (
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      )}
      {student && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Mail size={14} /> {student.email}
            </span>
            {student.phone && (
              <span className="inline-flex items-center gap-1.5">
                <Phone size={14} /> {student.phone}
              </span>
            )}
            <Badge tone={statusTone(student.accountStatus)}>
              {hopeAccountStatus(student.accountStatus)}
            </Badge>
          </div>

          <section>
            <h3 className="mb-2 text-sm font-bold text-ink">
              {tr("hopeRep:currentClasses")}
            </h3>
            {student.placements.length === 0 ? (
              <p className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                <Clock size={13} /> {tr("hopeRep:noCourseEnrollment")}
              </p>
            ) : (
              <ul className="space-y-2">
                {student.placements.map((p) => (
                  <li
                    key={p.classId}
                    className="flex flex-col gap-0.5 rounded-lg border border-line-light bg-slate-50/60 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-ink">
                      <CheckCircle2
                        size={13}
                        className="shrink-0 text-emerald-600"
                      />
                      <span className="truncate">{p.className}</span>
                    </span>
                    <span className="text-ink-muted">
                      {p.courseName} · {p.programName} ·{" "}
                      {tr("hopeRep:enrolledOn", {
                        date: formatDate(p.enrolledAt),
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {student.pastPlacements.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-bold text-ink">
                {tr("hopeRep:pastClasses")}
              </h3>
              <ul className="space-y-2">
                {student.pastPlacements.map((p) => (
                  <li
                    key={`${p.classId}-${p.enrolledAt}`}
                    className="flex flex-col gap-0.5 rounded-lg border border-line-light px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-ink">
                      <ArrowRightLeft
                        size={13}
                        className="shrink-0 text-ink-subtle"
                      />
                      <span className="truncate font-semibold">
                        {p.className}
                      </span>
                      <span className="truncate text-ink-muted">
                        · {p.courseName}
                      </span>
                    </span>
                    <span className="text-ink-muted">
                      {p.status === "Transferred"
                        ? tr("hopeRep:transferredTo", {
                            className: p.transferredToClassName ?? "—",
                            date: p.endedAt ? formatDate(p.endedAt) : "—",
                          })
                        : tr("hopeRep:droppedOn", {
                            date: p.endedAt ? formatDate(p.endedAt) : "—",
                          })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="text-sm font-bold text-ink">
              {tr("hopeRep:importHistory")}
            </h3>
            <ul className="divide-y divide-line">
              {student.imports.map((item) => (
                <ImportResult
                  key={`${item.batchId}-${item.submittedAt}`}
                  item={item}
                />
              ))}
            </ul>
          </section>
        </div>
      )}
    </Modal>
  );
}
