import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Award,
  BookOpenCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  FileText,
  ListChecks,
  PenLine,
  PlayCircle,
  UserCheck,
  Video,
} from "lucide-react";
import { EmptyState, ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { useAuth } from "@/features/auth/AuthContext";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { Assignment } from "@/features/assignments/types";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { Attendance } from "@/features/attendance/types";
import { SessionResources } from "@/features/materials/components/SessionResources";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import {
  StudentPhinGuide,
  type PhinGuideStep,
} from "@/features/student/guide/StudentPhinGuide";
import {
  isSubmitted,
  JOIN_LEAD_MS,
  sessionInstant,
  shortDayMonth,
  useNow,
  vnDateKey,
  weekdayLabel,
} from "@/features/student/home/homeTime";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

type Tab = "overview" | "materials" | "tasks" | "attendance";
type RailFilter = "all" | "past" | "upcoming";

const card = "rounded-2xl border border-line/70 bg-white";
const primaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-ink-subtle";
const secondaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line-dark bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50";

const isMeetingLink = (link?: string | null) => Boolean(link && /^https?:\/\//i.test(link));
const taskPath = (a: Assignment) =>
  `/student/assignments/${a.id}${a.hasInteractiveExercise ? "/exercise" : ""}`;

export default function SessionWorkspacePage() {
  const params = useParams();
  return (
    <ClassSessionSpace
      key={params.classId}
      rawClassId={params.classId}
      rawSessionId={params.sessionId}
    />
  );
}

function ClassSessionSpace({
  rawClassId,
  rawSessionId,
}: {
  rawClassId?: string;
  rawSessionId?: string;
}) {
  const { t } = useTranslation("classSpace");
  const navigate = useNavigate();
  const { user } = useAuth();
  const now = useNow();
  const classId = Number(rawClassId);
  const sessionId = Number(rawSessionId);
  const valid = [rawClassId, rawSessionId].every(
    (v) => /^\d+$/.test(v || "") && Number.isSafeInteger(Number(v)) && Number(v) > 0,
  );
  const [tab, setTab] = useState<Tab>("overview");

  const session = useApiResource((signal) => sessionsApi.get(sessionId, { signal }), [sessionId], {
    enabled: valid,
  });
  // Class-level data stays mounted while the learner moves between sessions.
  const ready = valid;
  const classSessions = useApiResource(
    (signal) =>
      collectPagedItems((pageNumber) =>
        sessionsApi.list({ classId, pageNumber, pageSize: 100, excludeCancelled: true }, { signal }),
      ),
    [classId],
    { enabled: ready },
  );
  const classTasks = useApiResource(
    (signal) =>
      collectPagedItems((pageNumber) =>
        assignmentsApi.list({ classId, pageNumber, pageSize: 100 }, { signal }),
      ),
    [classId],
    { enabled: ready },
  );
  const materials = useApiResource((signal) => sessionsApi.materials(sessionId, { signal }), [sessionId], {
    enabled: ready,
    queryKey: ["session-materials", sessionId],
  });
  const myAttendance = useApiResource(
    async (signal) =>
      pageItems<Attendance>(await attendanceApi.list(sessionId, { pageSize: 100 }, { signal })).find(
        (a) => a.studentId === user?.id && a.isRecorded,
      ) ?? null,
    [sessionId, user?.id],
    { enabled: ready },
  );

  const slots = useMemo(
    () =>
      [...(classSessions.data ?? [])]
        .filter((s) => s.status !== "Cancelled")
        .sort((a, b) => sessionInstant(a, "start") - sessionInstant(b, "start") || a.id - b.id),
    [classSessions.data],
  );
  const allTasks = useMemo(
    () => (classTasks.data ?? []).filter((a) => a.status !== "Draft"),
    [classTasks.data],
  );

  if (!valid)
    return <EmptyState title={t("invalidTitle")} description={t("invalidBody")} />;
  const fromRail = slots.find((s) => s.id === sessionId);
  const shown = session.data?.id === sessionId ? session.data : fromRail;
  if (session.error && !shown) return <ErrorState error={session.error} onRetry={session.reload} />;
  if (!shown) return <SkeletonState rows={6} />;
  if (shown.classId !== classId)
    return <EmptyState title={t("notFoundTitle")} description={t("notFoundBody")} />;

  const current = { ...fromRail, ...shown } as Session;
  const start = sessionInstant(current, "start");
  const end = sessionInstant(current, "end");
  const ended = now >= end;
  const live = now >= start && !ended;
  const minutesToStart = Math.ceil((start - now) / 60_000);
  const joinable = isMeetingLink(current.meetingLink) && now >= start - JOIN_LEAD_MS && !ended;
  const index = slots.findIndex((s) => s.id === current.id);
  const number = current.classSessionNumber ?? (index >= 0 ? index + 1 : null);
  const total = slots.length || 1;
  const doneCount = slots.filter((s) => sessionInstant(s, "end") <= now).length;
  const percent = Math.round((doneCount / total) * 100);
  const previous = index > 0 ? slots[index - 1] : null;
  const next = index >= 0 && index < slots.length - 1 ? slots[index + 1] : null;
  const sessionTasks = allTasks.filter((a) => a.sessionId === current.id);
  const overdue = (a: Assignment) => !isSubmitted(a) && Date.parse(a.deadline) <= now;
  const todo = sessionTasks.filter((a) => !isSubmitted(a));
  const lateTasks = todo.filter(overdue);
  const materialCount = pageItems(materials.data).length;
  const owesWork = new Set(allTasks.filter(overdue).map((a) => a.sessionId));

  const timing = current.status === "Cancelled"
    ? { label: t("status.cancelled"), tone: "mute" as const }
    : live
      ? { label: t("status.live"), tone: "live" as const }
      : ended
        ? { label: t("status.ended"), tone: "mute" as const }
        : minutesToStart <= 24 * 60
          ? {
              label:
                minutesToStart < 60
                  ? t("status.startsInMinutes", { count: minutesToStart })
                  : t("status.startsInHours", { count: Math.round(minutesToStart / 60) }),
              tone: "soon" as const,
            }
          : { label: t("status.upcoming"), tone: "info" as const };

  const join = () => window.open(current.meetingLink ?? "", "_blank", "noopener,noreferrer");
  const openSlot = (s: Session) => navigate(studentSlotPath(s.classId, s.id));

  // Phin follows what matters most on this session right now.
  const phin = live
    ? { line: t("phin.live"), mood: "excited" as const, action: joinable ? { label: t("join"), icon: <Video className="h-3.5 w-3.5" />, onClick: join } : undefined }
    : lateTasks[0]
      ? { line: t("phin.overdue", { title: lateTasks[0].title }), mood: "worried" as const, action: { label: t("openTask"), icon: <PenLine className="h-3.5 w-3.5" />, onClick: () => navigate(taskPath(lateTasks[0])) } }
      : !ended && minutesToStart <= 60
        ? { line: t("phin.soon", { count: minutesToStart }), mood: "excited" as const, action: materialCount ? { label: t("openMaterials"), icon: <FileText className="h-3.5 w-3.5" />, onClick: () => setTab("materials") } : undefined }
        : todo[0]
          ? { line: t("phin.todo", { count: todo.length }), mood: "happy" as const, action: { label: t("openTask"), icon: <PenLine className="h-3.5 w-3.5" />, onClick: () => navigate(taskPath(todo[0])) } }
          : ended
            ? { line: isMeetingLink(current.recordingLink) ? t("phin.endedRecording") : t("phin.ended"), mood: "happy" as const, action: next ? { label: t("nextSession"), icon: <ChevronRight className="h-3.5 w-3.5" />, onClick: () => openSlot(next) } : undefined }
            : { line: t("phin.default", { number: number ?? "" }), mood: "happy" as const, action: undefined };
  const steps: PhinGuideStep[] = [
    { target: "[data-guide='rail']", title: t("guide.railTitle"), body: t("guide.railBody") },
    { target: "[data-guide='join']", title: t("guide.joinTitle"), body: t("guide.joinBody") },
    { target: "[data-guide='checklist']", title: t("guide.checklistTitle"), body: t("guide.checklistBody") },
    { target: "[data-guide='tabs']", title: t("guide.tabsTitle"), body: t("guide.tabsBody") },
  ];

  return (
    <div data-workspace-scroll className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent pb-28 md:pb-6">
      {/* 1 · Class header */}
      <header className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-4 px-4 py-2 sm:px-5 lg:px-6">
        <div className="min-w-0">
          <nav aria-label={t("breadcrumb")} className="mb-1.5 flex min-w-0 items-center gap-2 text-xs text-ink-muted">
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <Link to="/student/courses" className="hover:text-brand-700">{t("myClasses")}</Link>
            <span aria-hidden="true">/</span>
            <span className="truncate">{current.className}</span>
          </nav>
          <div className="flex items-center gap-1.5">
            <h1 className="min-w-0 truncate text-xl font-semibold text-ink">{current.className}</h1>
            <Link to="/student/courses" aria-label={t("switchClass")} title={t("switchClass")} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-subtle hover:bg-slate-100 hover:text-ink">
              <ChevronsUpDown className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted sm:text-sm">
            {t("headerMeta", { mentor: current.mentorName, done: doneCount, total })}
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 max-sm:hidden" aria-label={t("progressLabel", { percent })}>
          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${percent}%` }} />
          </div>
          <span className="text-xs font-semibold tabular-nums text-ink-muted">{percent}%</span>
        </div>
      </header>

      <div className="mx-4 mb-5 flex min-w-0 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
        {/* 2 · Session rail */}
        <SessionRail
          slots={slots}
          loading={classSessions.loading}
          error={classSessions.error}
          onRetry={classSessions.reload}
          currentId={current.id}
          now={now}
          owesWork={owesWork}
          doneCount={doneCount}
          percent={percent}
          onOpen={openSlot}
        />

        <section className={cn(card, "w-full min-w-0 flex-1 self-start overflow-hidden")}>
          {/* 4 · Session hero */}
          <div className="flex flex-wrap items-start justify-between gap-4 px-4 pb-3 pt-4">
            <div className="flex min-w-0 gap-3">
              <div className="grid h-12 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-center text-brand-800">
                <div>
                  <div className="text-2xl font-semibold leading-7 tabular-nums">{current.sessionDate.slice(8, 10)}</div>
                  <div className="text-[10px] font-semibold">{t("monthShort", { month: Number(current.sessionDate.slice(5, 7)) })}</div>
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                  {number ? t("sessionOf", { number, total }) : null}
                  <Pill tone={timing.tone}>{timing.label}</Pill>
                </div>
                <h2 className="mt-0.5 break-words text-lg font-semibold text-ink [overflow-wrap:anywhere]">
                  {current.title || t("sessionFallback", { number: number ?? "" })}
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                  <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" aria-hidden="true" />{weekdayLabel(current.sessionDate, "long")} {shortDayMonth(current.sessionDate)} · {current.startTime.slice(0, 5)}–{current.endTime.slice(0, 5)}</span>
                  <span className="inline-flex items-center gap-1.5"><Video className="h-4 w-4" aria-hidden="true" />{isMeetingLink(current.meetingLink) ? t("online") : t("noLinkYet")}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" disabled={!previous} onClick={() => previous && openSlot(previous)} aria-label={t("previousSession")} className={cn(secondaryButton, "h-10 w-10 px-0")}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" disabled={!next} onClick={() => next && openSlot(next)} aria-label={t("nextSession")} className={cn(secondaryButton, "h-10 w-10 px-0")}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
              {ended && isMeetingLink(current.recordingLink) ? (
                <button type="button" data-guide="join" onClick={() => window.open(current.recordingLink ?? "", "_blank", "noopener,noreferrer")} className={primaryButton}><PlayCircle className="h-4 w-4" aria-hidden="true" />{t("watchRecording")}</button>
              ) : (
                <button type="button" data-guide="join" disabled={!joinable} onClick={join} title={!isMeetingLink(current.meetingLink) ? t("noLinkYet") : !joinable ? t("joinOpensAt", { time: current.startTime.slice(0, 5) }) : undefined} className={primaryButton}><Video className="h-4 w-4" aria-hidden="true" />{t("join")}</button>
              )}
            </div>
          </div>

          {/* 5 · Tabs */}
          <div data-guide="tabs" role="tablist" aria-label={t("tabsLabel")} className="flex gap-6 overflow-x-auto border-b border-line px-4 [scrollbar-width:none]">
            {([
              ["overview", t("tab.overview"), null],
              ["materials", t("tab.materials"), materials.loading ? null : materialCount],
              ["tasks", t("tab.tasks"), classTasks.loading ? null : sessionTasks.length],
              ["attendance", t("tab.attendance"), null],
            ] as const).map(([key, label, count]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={cn("relative flex h-11 shrink-0 items-center gap-1.5 text-sm font-semibold transition-colors", tab === key ? "text-brand-800" : "text-ink-muted hover:text-ink")}>
                {label}
                {count !== null && <span className="rounded-full bg-slate-100 px-1.5 text-xs tabular-nums text-ink-subtle">{count}</span>}
                {tab === key && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand-600" />}
              </button>
            ))}
          </div>

          {tab === "overview" && (
            <>
              <Checklist
                current={current}
                tasks={sessionTasks}
                materialCount={materialCount}
                now={now}
                ended={ended}
                joinable={joinable}
                onJoin={join}
                onMaterials={() => setTab("materials")}
                onTask={(a) => navigate(taskPath(a))}
                loading={classTasks.loading}
              />
              {/* 7 · Summary cards */}
              <div className="grid gap-3 border-t border-line p-4 sm:grid-cols-3">
                <SummaryCard icon={<FileText className="h-4 w-4" />} title={t("tab.materials")} body={t("summary.materials", { count: materialCount })} onClick={() => setTab("materials")} />
                <SummaryCard icon={<PenLine className="h-4 w-4" />} title={t("tab.tasks")} body={t("summary.tasks", { todo: todo.length, done: sessionTasks.length - todo.length })} onClick={() => setTab("tasks")} />
                <SummaryCard icon={<UserCheck className="h-4 w-4" />} title={t("summary.attendanceTitle")} body={myAttendance.data ? t(`attendance.${myAttendance.data.status}`) : ended ? t("attendance.pending") : t("attendance.notYet")} onClick={() => setTab("attendance")} />
              </div>
            </>
          )}
          {tab === "materials" && (
            <div className="p-4">
              <SessionResources key={sessionId} sessionId={sessionId} />
            </div>
          )}
          {tab === "tasks" && (
            <TaskList tasks={sessionTasks} loading={classTasks.loading} now={now} onOpen={(a) => navigate(taskPath(a))} />
          )}
          {tab === "attendance" && (
            <div className="space-y-4 p-4">
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-4">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-700"><UserCheck className="h-4 w-4" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{t("attendance.thisSession")}</p>
                  <p className="text-sm text-ink-muted">
                    {myAttendance.loading ? t("attendance.checking") : myAttendance.data ? t(`attendance.${myAttendance.data.status}`) : ended ? t("attendance.pending") : t("attendance.notYet")}
                    {myAttendance.data?.note ? ` · ${myAttendance.data.note}` : ""}
                  </p>
                </div>
              </div>
              {!classSessions.loading && slots.length > 0 && (
                <StudentAttendanceReport
                  classes={[{ classId, className: current.className, mentorName: current.mentorName, sessions: slots }]}
                  initialClassId={classId}
                  showClassFilter={false}
                />
              )}
            </div>
          )}
        </section>
      </div>

      <StudentPhinGuide guideKey="class-session" line={phin.line} mood={phin.mood} action={phin.action} tip={t("phin.tip")} steps={steps} />
    </div>
  );
}

function Pill({ tone, children }: { tone: "live" | "soon" | "info" | "mute"; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold", {
      live: "bg-emerald-50 text-emerald-700",
      soon: "bg-[var(--orange-100)] text-[var(--orange-700)]",
      info: "bg-brand-50 text-brand-800",
      mute: "bg-slate-100 text-ink-muted",
    }[tone])}>
      {tone === "live" && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" />}
      {children}
    </span>
  );
}

function SessionRail({
  slots, loading, error, onRetry, currentId, now, owesWork, doneCount, percent, onOpen,
}: {
  slots: Session[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  currentId: number;
  now: number;
  owesWork: Set<number | null | undefined>;
  doneCount: number;
  percent: number;
  onOpen: (s: Session) => void;
}) {
  const { t } = useTranslation("classSpace");
  const [filter, setFilter] = useState<RailFilter>("all");
  const today = vnDateKey(now);
  const shown = slots.filter((s) => {
    const past = sessionInstant(s, "end") <= now;
    return filter === "all" || (filter === "past" ? past : !past);
  });
  const months = [...new Set(shown.map((s) => s.sessionDate.slice(0, 7)))];
  // Bring the open session into view inside the rail without scrolling the page.
  const reveal = (el: HTMLElement | null) => {
    const box = el?.closest<HTMLElement>("[data-rail-scroll]");
    if (!el || !box) return;
    if (box.scrollWidth > box.clientWidth) box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
    if (box.scrollHeight > box.clientHeight) box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
  };
  const row = (s: Session, compact = false) => {
    const past = sessionInstant(s, "end") <= now;
    const active = s.id === currentId;
    const todayLive = s.sessionDate === today && !past;
    const n = s.classSessionNumber ?? slots.indexOf(s) + 1;
    if (compact)
      return (
        <button key={s.id} ref={active ? reveal : undefined} type="button" onClick={() => onOpen(s)} aria-current={active ? "page" : undefined} className={cn("relative flex shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-xs", active ? "border-brand-600 bg-brand-50 text-brand-800" : "border-line text-ink-muted")}>
          <span className="font-bold tabular-nums">{shortDayMonth(s.sessionDate)}</span>
          <span>{t("sessionShort", { number: n })}</span>
          {owesWork.has(s.id) && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />}
        </button>
      );
    return (
      <button key={s.id} ref={active ? reveal : undefined} type="button" onClick={() => onOpen(s)} aria-current={active ? "page" : undefined} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors", active ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-slate-50")}>
        <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", past ? "bg-emerald-600 text-white" : active ? "border-2 border-brand-600" : "border-2 border-line-dark")}>
          {past && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-tight text-ink">{weekdayLabel(s.sessionDate, "short")} {shortDayMonth(s.sessionDate)}</span>
          <span className="mt-0.5 block truncate text-xs leading-tight text-ink-muted">{t("sessionShort", { number: n })} · {todayLive ? <span className="font-semibold text-[var(--orange-700)]">{t("today")}</span> : `${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}`}</span>
        </span>
        {owesWork.has(s.id) && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" title={t("owesWork")} />}
      </button>
    );
  };

  return (
    <aside data-guide="rail" aria-label={t("railTitle")} className={cn(card, "w-full min-w-0 shrink-0 self-start px-4 pb-3 pt-3 min-[900px]:sticky min-[900px]:top-2 min-[900px]:w-52")}>
      <h2 className="text-sm font-semibold text-ink">{t("railTitle")}</h2>
      <div className="mt-2 flex items-center justify-between text-[10px] text-ink-muted">
        <span>{t("railProgress", { done: doneCount, total: slots.length })}</span>
        <span className="tabular-nums">{percent}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${percent}%` }} /></div>
      <div role="tablist" aria-label={t("railFilter")} className="mt-3 grid grid-cols-3 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
        {(["all", "past", "upcoming"] as const).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)} className={cn("rounded-lg py-1.5 transition-colors", filter === key ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>{t(`railFilters.${key}`)}</button>
        ))}
      </div>
      {loading ? (
        <div className="mt-3"><SkeletonState rows={4} /></div>
      ) : error ? (
        <div className="mt-3"><ErrorState error={error as { message?: string }} onRetry={onRetry} /></div>
      ) : shown.length === 0 ? (
        <p className="mt-4 text-center text-sm text-ink-muted">{t("railEmpty")}</p>
      ) : (
        <>
          <div data-rail-scroll className="relative mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] min-[900px]:hidden">{shown.map((s) => row(s, true))}</div>
          <div data-rail-scroll className="relative -mx-2 mt-3 hidden max-h-[calc(100dvh-15rem)] space-y-3 overflow-y-auto px-2 min-[900px]:block">
            {months.map((month) => (
              <div key={month}>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-ink-subtle">{t("monthLabel", { month: Number(month.slice(5, 7)), year: month.slice(0, 4) })}</p>
                {shown.filter((s) => s.sessionDate.startsWith(month)).map((s) => row(s))}
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

function Checklist({
  current, tasks, materialCount, now, ended, joinable, onJoin, onMaterials, onTask, loading,
}: {
  current: Session;
  tasks: Assignment[];
  materialCount: number;
  now: number;
  ended: boolean;
  joinable: boolean;
  onJoin: () => void;
  onMaterials: () => void;
  onTask: (a: Assignment) => void;
  loading: boolean;
}) {
  const { t } = useTranslation("classSpace");
  if (loading) return <div className="p-4"><SkeletonState rows={3} /></div>;
  type Item = { key: string; icon: ReactNode; title: string; sub: string; tone: "now" | "late" | "todo" | "done"; action?: { label: string; onClick: () => void; primary?: boolean; disabled?: boolean } };
  const items: Item[] = [];
  if (materialCount > 0)
    items.push({ key: "materials", icon: <FileText className="h-4 w-4" />, title: t("check.materials"), sub: t("check.materialsSub", { count: materialCount }), tone: "todo", action: { label: t("openMaterials"), onClick: onMaterials } });
  if (!ended && current.status !== "Cancelled")
    items.push({ key: "join", icon: <Video className="h-4 w-4" />, title: t("check.join", { time: current.startTime.slice(0, 5) }), sub: isMeetingLink(current.meetingLink) ? t("check.joinReady") : t("check.joinNoLink"), tone: "now", action: { label: t("joinShort"), onClick: onJoin, primary: true, disabled: !joinable } });
  if (ended && isMeetingLink(current.recordingLink))
    items.push({ key: "recording", icon: <PlayCircle className="h-4 w-4" />, title: t("check.recording"), sub: t("check.recordingSub"), tone: "todo", action: { label: t("watchRecording"), onClick: () => window.open(current.recordingLink ?? "", "_blank", "noopener,noreferrer") } });
  for (const a of [...tasks].sort((x, y) => Date.parse(x.deadline) - Date.parse(y.deadline))) {
    const done = isSubmitted(a);
    const late = !done && Date.parse(a.deadline) <= now;
    const graded = a.currentSubmission?.status === "Returned" && a.currentSubmission.currentGrade;
    items.push({
      key: `task-${a.id}`,
      icon: done ? <CheckCircle2 className="h-4 w-4" /> : a.hasInteractiveExercise ? <ListChecks className="h-4 w-4" /> : <PenLine className="h-4 w-4" />,
      title: a.title,
      sub: graded ? t("check.graded", { score: a.currentSubmission?.currentGrade?.score, max: a.maxScore }) : done ? t("check.submitted") : late ? (a.allowLateSubmission ? t("check.overdueLate") : t("check.closed")) : t("check.due", { day: weekdayLabel(vnDateKey(Date.parse(a.deadline)), "long"), date: shortDayMonth(vnDateKey(Date.parse(a.deadline))) }),
      tone: done ? "done" : late ? "late" : "todo",
      action: done ? { label: graded ? t("seeResult") : t("viewTask"), onClick: () => onTask(a) } : late && !a.allowLateSubmission ? undefined : { label: late ? t("submitLate") : t("doTask"), onClick: () => onTask(a) },
    });
  }

  if (!items.length)
    return (
      <section data-guide="checklist" className="flex flex-col items-center gap-3 p-10 text-center">
        <DolphinMascot size={84} mood="sleepy" />
        <h3 className="text-base font-bold text-ink">{t("emptyTitle")}</h3>
        <p className="max-w-sm text-sm text-ink-muted">{t("emptyBody")}</p>
        <Link to="/student/timetable" className={secondaryButton}><CalendarDays className="h-4 w-4" aria-hidden="true" />{t("openTimetable")}</Link>
      </section>
    );

  return (
    <section data-guide="checklist" className="p-4">
      <h3 className="text-base font-bold text-ink">{t("checkTitle")}</h3>
      <p className="text-sm text-ink-muted">{t("checkIntro")}</p>
      <ol className="mt-3 space-y-2">
        {items.map((item, i) => (
          <li key={item.key} className={cn("flex items-center gap-3 rounded-xl border p-3", item.tone === "late" ? "border-red-200 bg-red-50/60" : "border-line", item.tone === "done" && "bg-slate-50/60")}>
            <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", item.tone === "late" ? "bg-red-100 text-red-700" : item.tone === "now" ? "bg-[var(--orange-100)] text-[var(--orange-700)]" : item.tone === "done" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-ink-muted")}>{item.icon}</span>
            <div className="min-w-0 flex-1">
              <p className={cn("truncate text-sm font-semibold", item.tone === "done" ? "text-ink-muted" : "text-ink")}>{i + 1}. {item.title}</p>
              <p className={cn("truncate text-xs", item.tone === "late" ? "text-red-700" : "text-ink-subtle")}>{item.sub}</p>
            </div>
            {item.action && (
              <button type="button" disabled={item.action.disabled} onClick={item.action.onClick} className={cn(item.action.primary ? primaryButton : secondaryButton, "min-h-9 shrink-0 px-3 text-[13px]")}>{item.action.label}</button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function SummaryCard({ icon, title, body, onClick }: { icon: ReactNode; title: string; body: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-3 rounded-xl border border-line p-3 text-left transition-colors hover:border-brand-200 hover:bg-brand-50/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block truncate text-xs text-ink-subtle">{body}</span>
      </span>
    </button>
  );
}

function TaskList({ tasks, loading, now, onOpen }: { tasks: Assignment[]; loading: boolean; now: number; onOpen: (a: Assignment) => void }) {
  const { t } = useTranslation("classSpace");
  if (loading) return <div className="p-4"><SkeletonState rows={3} /></div>;
  if (!tasks.length)
    return (
      <div className="flex flex-col items-center gap-3 p-10 text-center">
        <DolphinMascot size={72} mood="happy" />
        <p className="font-semibold text-ink">{t("tasksEmptyTitle")}</p>
        <p className="max-w-sm text-sm text-ink-muted">{t("tasksEmptyBody")}</p>
      </div>
    );
  return (
    <ul className="divide-y divide-line">
      {[...tasks].sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline)).map((a) => {
        const done = isSubmitted(a);
        const late = !done && Date.parse(a.deadline) <= now;
        const grade = a.currentSubmission?.status === "Returned" ? a.currentSubmission.currentGrade : null;
        return (
          <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", late ? "bg-red-100 text-red-700" : done ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-ink-muted")}>
              {a.hasInteractiveExercise ? <ListChecks className="h-4 w-4" aria-hidden="true" /> : <BookOpenCheck className="h-4 w-4" aria-hidden="true" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold text-ink [overflow-wrap:anywhere]">{a.title}</p>
              <p className={cn("text-xs", late ? "text-red-700" : "text-ink-subtle")}>
                {a.hasInteractiveExercise ? t("typeOnline") : t("typeFile")} · {t("dueAt", { date: shortDayMonth(vnDateKey(Date.parse(a.deadline))) })} · {t("maxScore", { max: a.maxScore })}
              </p>
            </div>
            {grade ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700"><Award className="h-3.5 w-3.5" aria-hidden="true" />{grade.score} / {a.maxScore}</span>
            ) : done ? (
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t("check.submitted")}</span>
            ) : late ? (
              <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">{t("overdue")}</span>
            ) : null}
            <button type="button" onClick={() => onOpen(a)} disabled={late && !a.allowLateSubmission && !done} className={cn(done || late ? secondaryButton : primaryButton, "min-h-9 px-3 text-[13px]")}>
              {done ? (grade ? t("seeResult") : t("viewTask")) : late ? (a.allowLateSubmission ? t("submitLate") : t("closedShort")) : t("doTask")}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
