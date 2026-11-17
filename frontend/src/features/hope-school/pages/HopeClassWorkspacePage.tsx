import { Suspense, lazy, useState, type ReactNode } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  CalendarCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  FolderOpen,
  Info,
  UserRound,
  Users,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { Badge, statusTone } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { hopeClassStatus } from "../display";
import { formatSchedule, formatTimeRange } from "../reportFormat";
import {
  classQuery,
  classSessionQuery,
  loadReportStudentModal,
  prefetchReportStudent,
  type ReportStudentTarget,
} from "../reportQueries";
import SessionSlotList from "../components/class-workspace/SessionSlotList";
import ClassOverviewPanel from "../components/class-workspace/ClassOverviewPanel";
import SessionOverviewPanel from "../components/class-workspace/SessionOverviewPanel";
import SessionAttendancePanel from "../components/class-workspace/SessionAttendancePanel";
import SessionAssignmentsPanel from "../components/class-workspace/SessionAssignmentsPanel";
import SessionMaterialsPanel from "../components/class-workspace/SessionMaterialsPanel";
import type { StudentRowActions } from "../components/report/StudentReportTable";
import { sessionStatusStyle } from "../components/report/statusStyles";
import type { HopeClassCard, HopeSessionDetail } from "../types";

// The student modal is only needed after a click, so its code loads on demand.
const ReportStudentModal = lazy(loadReportStudentModal);

const TABS = ["overview", "attendance", "assignments", "materials"] as const;
type Tab = (typeof TABS)[number];

function positiveId(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function ClassHeader({
  card,
  onExport,
  exporting,
}: {
  card: HopeClassCard;
  onExport: () => void;
  exporting: boolean;
}) {
  const schedule = formatSchedule(card.schedule);
  const progress =
    card.totalSessions === 0 ? 0 : card.heldSessions / card.totalSessions;
  const facts = [
    {
      icon: <UserRound size={14} />,
      label: tr("hopeRep:classMentor"),
      value: card.mentorName ?? tr("hopeRep:mentorUnassigned"),
    },
    {
      icon: <CalendarClock size={14} />,
      label: tr("hopeRep:classSchedule"),
      value: schedule ?? tr("hopeRep:scheduleUnknown"),
    },
    {
      icon: <Users size={14} />,
      label: tr("hopeRep:classSize"),
      value: tr("hopeRep:hopeOfClassSize", {
        hope: card.hopeStudents,
        active: card.activeEnrollments,
        capacity: card.capacity,
      }),
    },
  ];

  return (
    <div className="rounded-xl border border-line bg-white p-5 shadow-2xs">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1
              className="line-clamp-2 min-w-0 break-words text-xl font-bold text-ink sm:text-2xl"
              title={card.className}
            >
              {card.className}
            </h1>
            <Badge tone={statusTone(card.status)}>
              {hopeClassStatus(card.status)}
            </Badge>
            <Badge tone="neutral">{tr("hopeRep:readOnlyBadge")}</Badge>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {card.courseName} · {card.programName}
            {card.startDate || card.endDate
              ? ` · ${card.startDate ? formatDate(card.startDate) : tr("hopeRep:tbd")} – ${card.endDate ? formatDate(card.endDate) : tr("hopeRep:tbd")}`
              : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onExport}
          disabled={exporting}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs hover:border-brand-300 hover:text-brand-700 disabled:opacity-50"
        >
          <Download size={15} />
          {exporting ? tr("hopeRep:exporting") : tr("hopeRep:exportClass")}
        </button>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {facts.map((fact) => (
          <div
            key={fact.label}
            className="min-w-0 rounded-lg bg-slate-50/80 px-3 py-2.5"
          >
            <dt className="flex items-center gap-1.5 text-[11px] text-ink-subtle">
              {fact.icon}
              {fact.label}
            </dt>
            <dd
              className="mt-0.5 truncate text-xs font-semibold text-ink"
              title={fact.value}
            >
              {fact.value}
            </dd>
          </div>
        ))}
        <div className="rounded-lg bg-slate-50/80 px-3 py-2.5">
          <dt className="flex items-center justify-between text-[11px] text-ink-subtle">
            <span>{tr("hopeRep:classProgress")}</span>
            <span className="font-semibold text-ink tabular-nums">
              {tr("hopeRep:taughtOf", {
                held: card.heldSessions,
                total: card.totalSessions,
              })}
            </span>
          </dt>
          <dd
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"
            aria-hidden="true"
          >
            {/* Width is the share of lessons held, a runtime value. */}
            <span
              className="block h-full rounded-full bg-brand-500"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function SessionView({
  classId,
  session,
  tab,
  onTab,
  previousId,
  nextId,
}: {
  classId: number;
  session: HopeSessionDetail;
  tab: Tab;
  onTab: (tab: Tab) => void;
  previousId: number | undefined;
  nextId: number | undefined;
}) {
  const style = sessionStatusStyle[session.status];
  const tabs: { value: Tab; label: string; icon: ReactNode; count?: number }[] =
    [
      {
        value: "overview",
        label: tr("hopeRep:tabOverview"),
        icon: <Info size={14} />,
      },
      {
        value: "attendance",
        label: tr("hopeRep:tabAttendance"),
        icon: <CalendarCheck size={14} />,
        count: session.attendance.length,
      },
      {
        value: "assignments",
        label: tr("hopeRep:tabAssignments"),
        icon: <ClipboardList size={14} />,
        count: session.assignments.length,
      },
      {
        value: "materials",
        label: tr("hopeRep:tabMaterials"),
        icon: <FolderOpen size={14} />,
        count: session.materials.length,
      },
    ];
  const base = `/hope-school-rep/classes/${classId}/sessions`;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-2xs">
      <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
            {tr("hopeRep:lessonNumber", { number: session.number })}
          </p>
          <h2 className="mt-0.5 break-words text-lg font-bold text-ink">
            {session.title || tr("hopeRep:untitledLesson")}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            {formatDate(session.date)} ·{" "}
            {formatTimeRange(session.startTime, session.endTime)}
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${style.tone}`}
            >
              {tr(style.key)}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {previousId !== undefined ? (
            <Link
              to={`${base}/${previousId}?tab=${tab}`}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              <ChevronLeft size={14} />
              {tr("hopeRep:previousLesson")}
            </Link>
          ) : null}
          {nextId !== undefined ? (
            <Link
              to={`${base}/${nextId}?tab=${tab}`}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              {tr("hopeRep:nextLessonButton")}
              <ChevronRight size={14} />
            </Link>
          ) : null}
        </div>
      </div>
      <div
        role="tablist"
        aria-label={tr("hopeRep:lessonTabs")}
        className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-3"
      >
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            id={`hope-tab-${t.value}`}
            aria-selected={tab === t.value}
            aria-controls="hope-tab-panel"
            onClick={() => onTab(t.value)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === t.value
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined ? (
              <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-ink-muted tabular-nums">
                {formatNumber(t.count)}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <div
        id="hope-tab-panel"
        role="tabpanel"
        aria-labelledby={`hope-tab-${tab}`}
        className="p-5"
      >
        {tab === "overview" ? <SessionOverviewPanel session={session} /> : null}
        {tab === "attendance" ? (
          <SessionAttendancePanel
            rows={session.attendance}
            cancelled={session.status === "Cancelled"}
          />
        ) : null}
        {tab === "assignments" ? (
          <SessionAssignmentsPanel assignments={session.assignments} />
        ) : null}
        {tab === "materials" ? (
          <SessionMaterialsPanel
            classId={classId}
            materials={session.materials}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Read-only class workspace for Hope School: lesson list on the left; on the right either the
 * class overview (figures, 20% rule, every student) or one lesson with four tabs. Nothing here
 * can change data.
 */
export default function HopeClassWorkspacePage() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const params = useParams();
  const classId = positiveId(params.classId);
  const sessionId = positiveId(params.sessionId);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab: Tab = TABS.includes(rawTab as Tab) ? (rawTab as Tab) : "overview";
  const [studentTarget, setStudentTarget] =
    useState<ReportStudentTarget | null>(null);
  const [exporting, setExporting] = useState(false);

  const detail = useQuery({
    ...classQuery(user?.id, classId ?? 0),
    enabled: classId !== undefined,
  });
  const session = useQuery({
    ...classSessionQuery(user?.id, classId ?? 0, sessionId ?? 0),
    enabled: classId !== undefined && sessionId !== undefined,
    // Moving between lessons keeps the current one on screen until the next arrives.
    placeholderData: keepPreviousData,
  });

  // The React Compiler memoizes these handlers; no manual useMemo needed.
  const actions: StudentRowActions = {
    onOpen: (cls, studentId) => setStudentTarget({ classId: cls, studentId }),
    onPreview: (cls, studentId) =>
      prefetchReportStudent(queryClient, user?.id, {
        classId: cls,
        studentId,
      }),
  };

  const sessions = detail.data?.sessions ?? [];
  const index = sessions.findIndex((s) => s.sessionId === sessionId);
  const previousId = index > 0 ? sessions[index - 1].sessionId : undefined;
  const nextId =
    index >= 0 && index < sessions.length - 1
      ? sessions[index + 1].sessionId
      : undefined;

  async function exportClass() {
    if (!classId || exporting) return;
    setExporting(true);
    try {
      const blob = await hopeSchoolApi.exportClass(classId, getLanguage());
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `hope_school_class_${classId}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(tr("hopeRep:reportExported"));
    } catch (cause) {
      toast.error(getErrorMessage(normalizeApiError(cause)));
    } finally {
      setExporting(false);
    }
  }

  const card = detail.data?.class;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
        <Link to="/hope-school-rep" className="hover:text-brand-700">
          {tr("hopeRep:overview")}
        </Link>
        <span>/</span>
        <Link to="/hope-school-rep/classes" className="hover:text-brand-700">
          {tr("hopeRep:classesTitle")}
        </Link>
        {card ? (
          <>
            <span>/</span>
            <span className="truncate normal-case text-brand-700">
              {card.className}
            </span>
          </>
        ) : null}
      </div>

      {classId === undefined || detail.isError ? (
        <ErrorState
          error={
            detail.isError
              ? normalizeApiError(detail.error)
              : { message: tr("hopeRep:classNotFound") }
          }
          onRetry={detail.isError ? () => void detail.refetch() : undefined}
        />
      ) : null}
      {detail.isPending && classId !== undefined ? (
        <LoadingState label={tr("hopeRep:classLoading")} />
      ) : null}

      {card && detail.data ? (
        <>
          <ClassHeader
            card={card}
            onExport={() => void exportClass()}
            exporting={exporting}
          />
          <div className="grid items-start gap-5 lg:grid-cols-[300px,minmax(0,1fr)]">
            <SessionSlotList
              classId={card.classId}
              sessions={sessions}
              selectedId={sessionId}
              onPreview={(id) =>
                void queryClient.prefetchQuery(
                  classSessionQuery(user?.id, card.classId, id),
                )
              }
            />
            <div className="min-w-0">
              {sessionId === undefined ? (
                <ClassOverviewPanel
                  report={detail.data.report}
                  actions={actions}
                />
              ) : session.isError ? (
                <ErrorState
                  error={normalizeApiError(session.error)}
                  onRetry={() => void session.refetch()}
                />
              ) : session.data ? (
                <div
                  className={
                    session.isPlaceholderData ? "opacity-60" : undefined
                  }
                  aria-busy={session.isPlaceholderData}
                >
                  <SessionView
                    classId={card.classId}
                    session={session.data}
                    tab={tab}
                    onTab={(value) =>
                      setSearchParams(
                        value === "overview" ? {} : { tab: value },
                        { replace: true, preventScrollReset: true },
                      )
                    }
                    previousId={previousId}
                    nextId={nextId}
                  />
                </div>
              ) : (
                <LoadingState label={tr("hopeRep:lessonLoading")} />
              )}
            </div>
          </div>
        </>
      ) : null}

      {studentTarget ? (
        <Suspense fallback={null}>
          <ReportStudentModal
            target={studentTarget}
            onClose={() => setStudentTarget(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
