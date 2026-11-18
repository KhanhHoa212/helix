import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  GraduationCap,
  History,
  Info,
  Mail,
  Phone,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { Badge, Button, Modal, statusTone } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { hopeAccountStatus } from "../display";
import type { HopeSchoolStudentImport } from "../types";
import StudentAvatar from "./StudentAvatar";
import { AttendanceLogTab, GradebookTab } from "./StudentHistoryTabs";

type DetailTab = "overview" | "attendance" | "gradebook";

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

function Section({
  icon,
  title,
  count,
  children,
}: {
  icon: ReactNode;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
        <span className="text-brand-700">{icon}</span>
        {title}
        {count !== undefined && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
            {formatNumber(count)}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

function ImportResult({ item }: { item: HopeSchoolStudentImport }) {
  return (
    <li className="flex items-start justify-between gap-3 px-3.5 py-2.5">
      <div className="min-w-0">
        <Link
          to={`/hope-school-rep/import/history/${item.batchId}`}
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
        >
          {tr("hopeRep:batchId", { id: item.batchId })}
          <ExternalLink size={12} />
        </Link>
        <p className="truncate text-xs text-ink-muted">
          {formatDateTime(item.submittedAt)}
          {item.className ? ` · ${item.className}` : ""}
        </p>
        {item.rejectionReason && item.reviewStatus !== "Accepted" && (
          <p className="mt-1 rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-800">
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
  const [tab, setTab] = useState<DetailTab>("overview");
  const close = () => {
    setTab("overview");
    onClose();
  };
  const detailTabs: { value: DetailTab; label: string }[] = [
    { value: "overview", label: tr("hopeRep:tabOverview") },
    { value: "attendance", label: tr("hopeRep:attendanceHistoryTab") },
    { value: "gradebook", label: tr("hopeRep:gradebookTab") },
  ];

  return (
    <Modal
      open={studentId !== null}
      onClose={close}
      size="lg"
      title={tr("hopeRep:studentDetailTitle")}
      description={tr("hopeRep:studentDetailIntro")}
      footer={
        <div className="flex w-full justify-end">
          <Button variant="outline" size="sm" onClick={close}>
            {tr("hopeRep:close")}
          </Button>
        </div>
      }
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
        <div className="space-y-6">
          {/* Profile */}
          <div className="rounded-xl border border-line bg-slate-50/60 p-4">
            <div className="flex items-start gap-3.5">
              <StudentAvatar name={student.fullName} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="break-words text-lg font-bold text-ink">
                    {student.fullName}
                  </p>
                  <Badge tone={statusTone(student.accountStatus)}>
                    {hopeAccountStatus(student.accountStatus)}
                  </Badge>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-muted">
                  <a
                    href={`mailto:${student.email}`}
                    className="inline-flex min-w-0 items-center gap-1.5 hover:text-brand-700"
                  >
                    <Mail size={13} className="shrink-0" />
                    <span className="truncate">{student.email}</span>
                  </a>
                  {student.phone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone size={13} className="shrink-0" />
                      {student.phone}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {student.accountStatus === "Pending" && (
              <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <Info size={13} className="mt-0.5 shrink-0" />
                {tr("hopeRep:accountPendingHint")}
              </p>
            )}
          </div>

          {/* At a glance */}
          <dl className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line text-center">
            {[
              {
                label: tr("hopeRep:currentClasses"),
                value: student.placements.length,
              },
              {
                label: tr("hopeRep:pastClasses"),
                value: student.pastPlacements.length,
              },
              {
                label: tr("hopeRep:importHistory"),
                value: student.imports.length,
              },
            ].map((stat) => (
              <div key={stat.label} className="px-2 py-3">
                <dt className="text-[11px] font-semibold text-ink-subtle">
                  {stat.label}
                </dt>
                <dd className="mt-0.5 text-xl font-extrabold text-ink tabular-nums">
                  {formatNumber(stat.value)}
                </dd>
              </div>
            ))}
          </dl>

          {/* Three views: classes and lists, attendance across classes, results. */}
          <div
            role="tablist"
            aria-label={tr("hopeRep:studentDetailTitle")}
            className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line"
          >
            {detailTabs.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={tab === t.value}
                onClick={() => setTab(t.value)}
                className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                  tab === t.value
                    ? "border-brand-600 text-brand-700"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "attendance" ? (
            <AttendanceLogTab studentId={student.studentId} />
          ) : tab === "gradebook" ? (
            <GradebookTab studentId={student.studentId} />
          ) : (
            <div className="space-y-6">
              <Section
                icon={<GraduationCap size={16} />}
                title={tr("hopeRep:currentClasses")}
              >
                {student.placements.length === 0 ? (
                  <p className="flex items-center gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/60 px-3.5 py-3 text-xs font-medium text-amber-800">
                    <Clock size={14} className="shrink-0" />
                    {tr("hopeRep:noCourseEnrollment")}
                  </p>
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {student.placements.map((p) => (
                      <li
                        key={p.classId}
                        className="min-w-0 rounded-lg border border-emerald-200/70 bg-emerald-50/40 px-3.5 py-2.5"
                      >
                        <p
                          className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-ink"
                          title={p.className}
                        >
                          <CheckCircle2
                            size={14}
                            className="shrink-0 text-emerald-600"
                          />
                          <Link
                            to={`/hope-school-rep/classes/${p.classId}`}
                            className="truncate hover:text-brand-700 hover:underline"
                          >
                            {p.className}
                          </Link>
                        </p>
                        <p
                          className="mt-0.5 truncate text-xs text-ink-muted"
                          title={`${p.courseName} · ${p.programName}`}
                        >
                          {p.courseName} · {p.programName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-subtle">
                          {tr("hopeRep:enrolledOn", {
                            date: formatDate(p.enrolledAt),
                          })}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              {student.pastPlacements.length > 0 && (
                <Section
                  icon={<ArrowRightLeft size={16} />}
                  title={tr("hopeRep:pastClasses")}
                  count={student.pastPlacements.length}
                >
                  <ol className="space-y-2 border-l-2 border-line pl-4">
                    {student.pastPlacements.map((p) => (
                      <li
                        key={`${p.classId}-${p.enrolledAt}`}
                        className="relative text-xs"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-slate-400 ring-2 ring-white"
                        />
                        <p className="truncate font-semibold text-ink">
                          {p.className}
                          <span className="font-normal text-ink-muted">
                            {" "}
                            · {p.courseName}
                          </span>
                        </p>
                        <p className="text-ink-muted">
                          {p.status === "Transferred"
                            ? tr("hopeRep:transferredTo", {
                                className: p.transferredToClassName ?? "—",
                                date: p.endedAt ? formatDate(p.endedAt) : "—",
                              })
                            : tr("hopeRep:droppedOn", {
                                date: p.endedAt ? formatDate(p.endedAt) : "—",
                              })}
                        </p>
                      </li>
                    ))}
                  </ol>
                </Section>
              )}

              <Section
                icon={<History size={16} />}
                title={tr("hopeRep:importHistory")}
                count={student.imports.length}
              >
                {student.imports.length === 0 ? (
                  <p className="flex items-center gap-2 text-xs text-ink-subtle">
                    <FileSpreadsheet size={14} />—
                  </p>
                ) : (
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {student.imports.map((item) => (
                      <ImportResult
                        key={`${item.batchId}-${item.submittedAt}`}
                        item={item}
                      />
                    ))}
                  </ul>
                )}
              </Section>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
