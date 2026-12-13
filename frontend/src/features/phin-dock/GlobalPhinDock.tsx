import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Bot,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  Fish,
  FolderOpen,
  GraduationCap,
  Lightbulb,
  Maximize2,
  MessageSquare,
  Paperclip,
  School,
  ScrollText,
  Search,
  UserRound,
  Users,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ErrorState } from "@/components/common/AsyncStates";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { useAuth } from "@/features/auth/AuthContext";
import type { UserRole } from "@/features/auth/types";
import { useClassAssistantState } from "@/features/class-assistant/state/ClassAssistantStateProvider";
import {
  classMessageKeys,
  classMessagesApi,
  type ClassMessageInboxClass,
} from "@/features/class-messages/api/classMessagesApi";
import { ClassQaPanel } from "@/features/class-messages/components/ClassQaPanel";
import {
  chatPreviewText,
  subscribeChatAlerts,
  type ClassMessageRealtimePayload,
} from "@/features/class-messages/realtime/classMessageRealtime";
import { useTranslation } from "@/shared/i18n";
import { saveGuideSeen } from "@/shared/i18n/preferences";
import { cn } from "@/shared/utils/cn";
import { formatTime } from "@/shared/utils/date";
import { toPagePx } from "@/shared/utils/zoom";
import { usePhinDock } from "./PhinDockProvider";

interface RoleShortcut {
  to: string;
  labelKey:
    | "shortcuts.studentCourses"
    | "shortcuts.studentTimetable"
    | "shortcuts.studentLearning"
    | "shortcuts.studentPond"
    | "shortcuts.studentProficiency"
    | "shortcuts.mentorClasses"
    | "shortcuts.mentorTimetable"
    | "shortcuts.mentorGrading"
    | "shortcuts.mentorAssignments"
    | "shortcuts.mentorMaterials"
    | "shortcuts.coordinatorClasses"
    | "shortcuts.coordinatorSessions"
    | "shortcuts.coordinatorImportReviews"
    | "shortcuts.coordinatorAssessments"
    | "shortcuts.coordinatorMonitoring"
    | "shortcuts.adminUsers"
    | "shortcuts.adminClasses"
    | "shortcuts.adminMonitoring"
    | "shortcuts.adminAudit"
    | "shortcuts.adminImportReviews"
    | "shortcuts.hopeClasses"
    | "shortcuts.hopeStudents"
    | "shortcuts.hopeImport"
    | "shortcuts.hopeHistory"
    | "shortcuts.hopeMonitoring";
  icon: LucideIcon;
}

const ROLE_SHORTCUTS: Record<UserRole, RoleShortcut[]> = {
  Student: [
    {
      to: "/student/courses",
      labelKey: "shortcuts.studentCourses",
      icon: School,
    },
    {
      to: "/student/timetable",
      labelKey: "shortcuts.studentTimetable",
      icon: CalendarDays,
    },
    {
      to: "/student/learning",
      labelKey: "shortcuts.studentLearning",
      icon: BookOpen,
    },
    { to: "/student/pond", labelKey: "shortcuts.studentPond", icon: Fish },
    {
      to: "/student/proficiency",
      labelKey: "shortcuts.studentProficiency",
      icon: UserRound,
    },
  ],
  Mentor: [
    {
      to: "/mentor/classes",
      labelKey: "shortcuts.mentorClasses",
      icon: School,
    },
    {
      to: "/mentor/timetable",
      labelKey: "shortcuts.mentorTimetable",
      icon: CalendarDays,
    },
    {
      to: "/mentor/grading",
      labelKey: "shortcuts.mentorGrading",
      icon: FileCheck2,
    },
    {
      to: "/mentor/assignments",
      labelKey: "shortcuts.mentorAssignments",
      icon: ClipboardCheck,
    },
    {
      to: "/mentor/materials",
      labelKey: "shortcuts.mentorMaterials",
      icon: FolderOpen,
    },
  ],
  Coordinator: [
    {
      to: "/coordinator/classes",
      labelKey: "shortcuts.coordinatorClasses",
      icon: School,
    },
    {
      to: "/coordinator/sessions",
      labelKey: "shortcuts.coordinatorSessions",
      icon: CalendarDays,
    },
    {
      to: "/coordinator/import-reviews",
      labelKey: "shortcuts.coordinatorImportReviews",
      icon: FileCheck2,
    },
    {
      to: "/coordinator/assessments",
      labelKey: "shortcuts.coordinatorAssessments",
      icon: ClipboardList,
    },
    {
      to: "/coordinator/monitoring",
      labelKey: "shortcuts.coordinatorMonitoring",
      icon: Activity,
    },
  ],
  Admin: [
    { to: "/admin/users", labelKey: "shortcuts.adminUsers", icon: Users },
    {
      to: "/admin/academic/classes",
      labelKey: "shortcuts.adminClasses",
      icon: School,
    },
    {
      to: "/admin/monitoring",
      labelKey: "shortcuts.adminMonitoring",
      icon: Activity,
    },
    { to: "/admin/audit", labelKey: "shortcuts.adminAudit", icon: ScrollText },
    {
      to: "/admin/import-reviews",
      labelKey: "shortcuts.adminImportReviews",
      icon: FileCheck2,
    },
  ],
  HopeSchoolRepresentative: [
    {
      to: "/hope-school-rep/classes",
      labelKey: "shortcuts.hopeClasses",
      icon: GraduationCap,
    },
    {
      to: "/hope-school-rep/students",
      labelKey: "shortcuts.hopeStudents",
      icon: Users,
    },
    {
      to: "/hope-school-rep/import",
      labelKey: "shortcuts.hopeImport",
      icon: FileSpreadsheet,
    },
    {
      to: "/hope-school-rep/import/history",
      labelKey: "shortcuts.hopeHistory",
      icon: ClipboardCheck,
    },
    {
      to: "/hope-school-rep/monitoring",
      labelKey: "shortcuts.hopeMonitoring",
      icon: Activity,
    },
  ],
};

function nameInitials(name?: string | null) {
  const parts = (name || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isShortcutActive(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * Global swimming Phin dolphin companion present across every authenticated role and page.
 * Clicking Phin swims the mascot smoothly upward and unfurls a role-tailored menu downward,
 * with embedded Messenger Q&A for students/mentors and AI assistant launch for admins/coordinators.
 */
export default function GlobalPhinDock() {
  const { user, role } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation("phinDock");
  const { t: tGuide } = useTranslation("studentGuide");
  const { t: tHome } = useTranslation("studentHome");
  const classAssistant = useClassAssistantState();
  const {
    open,
    setOpen,
    toggleOpen,
    view,
    setView,
    selectedClassId,
    setSelectedClassId,
    selectedStudentId,
    setSelectedStudentId,
    pageContext,
  } = usePhinDock();

  const dockRef = useRef<HTMLElement>(null);
  const surgeTimerRef = useRef<number | null>(null);
  const [swimSurge, setSwimSurge] = useState(false);
  const [leapTick, setLeapTick] = useState(0);
  const [studentSearch, setStudentSearch] = useState("");
  const [tipIndex, setTipIndex] = useState(-1);
  const [showClassTip, setShowClassTip] = useState(false);
  const [walkthroughStep, setWalkthroughStep] = useState<number | null>(null);
  const [spot, setSpot] = useState<{ target: string; rect: DOMRect } | null>(
    null,
  );

  const canMessage = role === "Student" || role === "Mentor";
  const hasAiAssistant = role === "Admin" || role === "Coordinator";

  // Lightweight single-request inbox summary for Student & Mentor unread badge + class list.
  const inboxQuery = useQuery({
    queryKey: classMessageKeys.inbox(),
    queryFn: ({ signal }) => classMessagesApi.getInbox(signal),
    enabled: Boolean(user && canMessage),
    staleTime: 30_000,
    refetchInterval: open ? 20_000 : 60_000,
    refetchOnWindowFocus: true,
  });

  const inboxClasses = useMemo(
    () => inboxQuery.data?.classes ?? [],
    [inboxQuery.data],
  );
  const totalUnread = inboxQuery.data?.totalUnreadCount ?? 0;

  // Incoming chat shows as a bubble above Phin instead of a corner toast.
  const [chatBubble, setChatBubble] =
    useState<ClassMessageRealtimePayload | null>(null);
  useEffect(
    () =>
      subscribeChatAlerts((payload) => {
        setChatBubble(payload);
        setLeapTick((n) => n + 1);
      }),
    [],
  );
  useEffect(() => {
    if (!chatBubble) return;
    const timer = window.setTimeout(() => setChatBubble(null), 8000);
    return () => window.clearTimeout(timer);
  }, [chatBubble]);

  // A new chat message raises the count: Phin leaps to catch the eye, like a chat head bouncing.
  const [seenUnread, setSeenUnread] = useState(totalUnread);
  if (totalUnread !== seenUnread) {
    setSeenUnread(totalUnread);
    if (totalUnread > seenUnread && !open) setLeapTick((n) => n + 1);
  }

  // Resolve the active class for embedded Messenger chat.
  const activeClassId =
    selectedClassId ??
    (inboxClasses.length === 1 ? inboxClasses[0].classId : null);

  const activeClassMeta: ClassMessageInboxClass | null = useMemo(() => {
    if (!activeClassId) return null;
    const fromInbox = inboxClasses.find((c) => c.classId === activeClassId);
    if (fromInbox) return fromInbox;
    if (pageContext?.classId === activeClassId) {
      return {
        classId: activeClassId,
        className: pageContext.classNameLabel || "",
        courseName: "",
        mentorName: pageContext.partnerName ?? null,
        unreadCount: 0,
        messageCount: 0,
        lastMessagePreview: null,
        lastHasAttachments: false,
        lastMessageAt: null,
        lastStudentId: null,
        lastStudentName: null,
      };
    }
    return null;
  }, [activeClassId, inboxClasses, pageContext]);

  // Mentor student threads for the selected class inside Phin.
  const mentorThreadsQuery = useQuery({
    queryKey: classMessageKeys.threads(activeClassId ?? 0),
    queryFn: ({ signal }) =>
      classMessagesApi.getThreads(activeClassId!, signal),
    enabled: Boolean(
      open &&
        view === "chat" &&
        role === "Mentor" &&
        activeClassId !== null &&
        activeClassId > 0,
    ),
    staleTime: 15_000,
  });

  const filteredMentorThreads = useMemo(() => {
    const items = mentorThreadsQuery.data ?? [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.studentName.toLowerCase().includes(q) ||
        item.studentEmail.toLowerCase().includes(q),
    );
  }, [mentorThreadsQuery.data, studentSearch]);

  const activeMentorThread = useMemo(
    () =>
      selectedStudentId
        ? ((mentorThreadsQuery.data ?? []).find(
            (item) => item.studentId === selectedStudentId,
          ) ?? null)
        : null,
    [mentorThreadsQuery.data, selectedStudentId],
  );

  // Walkthrough spotlight measurement for Student class guide steps.
  const steps = pageContext?.steps ?? [];
  const guideKey = pageContext?.guideKey;
  const currentWalkthrough =
    walkthroughStep !== null ? steps[walkthroughStep] : undefined;

  const finishWalkthrough = useCallback(() => {
    if (guideKey) {
      saveGuideSeen(guideKey);
    }
    setWalkthroughStep(null);
  }, [guideKey]);

  useLayoutEffect(() => {
    const target = currentWalkthrough?.target;
    const element = target ? document.querySelector<HTMLElement>(target) : null;
    if (!target || !element) return;
    const initialRect = element.getBoundingClientRect();
    if (initialRect.top < 72 || initialRect.bottom > window.innerHeight - 120) {
      element.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    const measure = () =>
      setSpot({ target, rect: element.getBoundingClientRect() });
    const frame = window.requestAnimationFrame(measure);
    const timer = window.setInterval(measure, 250);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [currentWalkthrough]);

  // Cleanup surge timeout on unmount.
  useEffect(
    () => () => {
      if (surgeTimerRef.current !== null) {
        window.clearTimeout(surgeTimerRef.current);
      }
    },
    [],
  );

  // Close on Escape; close quick menu on outside click (chat stays open per I20 to protect drafts).
  useEffect(() => {
    if (!open && walkthroughStep === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (walkthroughStep !== null) {
        finishWalkthrough();
        return;
      }
      if (open) setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!open || view === "chat") return;
      if (
        event.target instanceof Node &&
        !dockRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, view, walkthroughStep, finishWalkthrough, setOpen]);

  const triggerSwimSurge = () => {
    setSwimSurge(true);
    setLeapTick((n) => n + 1);
    if (surgeTimerRef.current !== null) {
      window.clearTimeout(surgeTimerRef.current);
    }
    surgeTimerRef.current = window.setTimeout(() => {
      setSwimSurge(false);
      surgeTimerRef.current = null;
    }, 640);
  };

  const handleToggleDolphin = () => {
    setChatBubble(null);
    triggerSwimSurge();
    toggleOpen();
  };

  const openChatFlow = () => {
    setStudentSearch("");
    setSelectedStudentId(null);
    if (pageContext?.classId) {
      setSelectedClassId(pageContext.classId);
    } else if (inboxClasses.length === 1) {
      setSelectedClassId(inboxClasses[0].classId);
    } else {
      setSelectedClassId(null);
    }
    setView("chat");
  };

  const openChatFromBubble = (payload: ClassMessageRealtimePayload) => {
    setChatBubble(null);
    setStudentSearch("");
    setSelectedClassId(payload.message.classId);
    setSelectedStudentId(role === "Mentor" ? payload.message.studentId : null);
    setView("chat");
    setOpen(true);
  };

  const openGuideFlow = () => {
    setTipIndex(-1);
    setShowClassTip(false);
    setView("guide");
  };

  const handleShortcutClick = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  const handleOpenClassAssistant = () => {
    setOpen(false);
    classAssistant.setOpen(true);
  };

  // Yield cleanly when the full AI Class Assistant dock is open (Admin / Coordinator).
  if (!user || !role || (hasAiAssistant && classAssistant.open)) {
    return null;
  }

  const shortcuts = ROLE_SHORTCUTS[role] ?? [];
  const hasStudentHomeGuide =
    role === "Student" && pageContext?.key === "student-home";
  const hasStudentClassGuide =
    role === "Student" && pageContext?.key === "student-class";
  const effectiveMood: PhinMood =
    open || swimSurge
      ? "excited"
      : (pageContext?.mood ?? (totalUnread > 0 ? "excited" : "happy"));
  const avoidComposer = !open && Boolean(pageContext?.avoidBottomRightComposer);

  const walkthroughRect =
    spot && currentWalkthrough?.target === spot.target ? spot.rect : null;
  const walkthroughPortal =
    currentWalkthrough &&
    createPortal(
      <div
        className="fixed inset-0 z-[80]"
        role="dialog"
        aria-modal="true"
        aria-label={tGuide("walkthroughLabel")}
      >
        <button
          type="button"
          aria-label={tGuide("skip")}
          onClick={finishWalkthrough}
          className="absolute inset-0 cursor-default bg-slate-950/35"
        />
        {walkthroughRect && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute rounded-2xl ring-4 ring-white shadow-[0_0_0_9999px_rgb(15_23_42/0.35)] transition-all duration-300"
            style={{
              left: toPagePx(walkthroughRect.left - 6),
              top: toPagePx(walkthroughRect.top - 6),
              width: toPagePx(walkthroughRect.width + 12),
              height: toPagePx(walkthroughRect.height + 12),
            }}
          />
        )}
        <div className="pointer-events-none absolute bottom-24 right-4 flex max-w-[22rem] items-end gap-2 max-sm:left-4 sm:bottom-6 sm:right-6">
          <div className="pointer-events-auto rounded-2xl border border-line bg-surface p-4 shadow-xl">
            <p className="text-xs font-semibold text-brand-700">
              {tGuide("stepOf", {
                step: (walkthroughStep ?? 0) + 1,
                total: steps.length,
              })}
            </p>
            <p className="mt-1 font-bold text-ink">
              {currentWalkthrough.title}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              {currentWalkthrough.body}
            </p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={finishWalkthrough}
                className="cursor-pointer text-xs font-semibold text-ink-subtle hover:text-ink"
              >
                {tGuide("skip")}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() =>
                  walkthroughStep !== null && walkthroughStep + 1 < steps.length
                    ? setWalkthroughStep(walkthroughStep + 1)
                    : finishWalkthrough()
                }
                className="inline-flex min-h-8 cursor-pointer items-center rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700"
              >
                {walkthroughStep !== null && walkthroughStep + 1 < steps.length
                  ? tGuide("next")
                  : tGuide("done")}
              </button>
            </div>
          </div>
          <div className="pointer-events-auto shrink-0">
            <DolphinMascot size={64} swim mood="excited" />
          </div>
        </div>
      </div>,
      document.body,
    );

  // Determine back button & title when inside chat/guide views.
  const canSwitchClass = inboxClasses.length > 1;
  const handleBack = () => {
    if (view === "chat") {
      if (role === "Mentor" && selectedStudentId !== null) {
        setSelectedStudentId(null);
        return;
      }
      if (activeClassId !== null && canSwitchClass) {
        setSelectedClassId(null);
        setSelectedStudentId(null);
        return;
      }
    }
    setView("menu");
  };

  const handleExpandFullChat = () => {
    if (!activeClassId) return;
    setOpen(false);
    if (
      pageContext?.classId === activeClassId &&
      pageContext.onExpandFullChat
    ) {
      pageContext.onExpandFullChat();
      return;
    }
    if (role === "Student") {
      navigate(`/student/classes/${activeClassId}?view=messages`);
    } else if (role === "Mentor") {
      navigate(
        `/mentor/classes/${activeClassId}?view=messages${selectedStudentId ? `&studentId=${selectedStudentId}` : ""}`,
      );
    }
  };

  const showStudentMessenger =
    role === "Student" && activeClassId !== null && activeClassId > 0;
  const showMentorMessenger =
    role === "Mentor" &&
    activeClassId !== null &&
    activeClassId > 0 &&
    selectedStudentId !== null;
  const showMentorThreads =
    role === "Mentor" &&
    activeClassId !== null &&
    activeClassId > 0 &&
    selectedStudentId === null;

  const panelHeaderTitle = (() => {
    if (view === "menu") {
      return `Phin · ${t(`roles.${role}`)}`;
    }
    if (view === "guide") {
      return hasStudentHomeGuide
        ? t("student.todayAgenda")
        : t("student.classNote");
    }
    if (showStudentMessenger) {
      return activeClassMeta?.className || t("student.messageMentor");
    }
    if (showMentorMessenger) {
      return activeMentorThread?.studentName || t("mentor.studentQa");
    }
    if (showMentorThreads) {
      return activeClassMeta?.className || t("mentor.chooseStudent");
    }
    return role === "Mentor"
      ? t("mentor.chooseClass")
      : t("student.chooseClass");
  })();

  const isChatSized = view === "chat";

  return (
    <>
      {walkthroughPortal}
      <aside
        ref={dockRef}
        aria-label={open ? t("closeMenu") : t("openMenu")}
        data-global-phin-dock="true"
        className={cn(
          "global-phin-dock pointer-events-none fixed right-3 z-[65] flex flex-col items-end transition-[bottom,right] duration-300 ease-out md:right-4",
          avoidComposer
            ? "bottom-[104px] max-md:bottom-[120px]"
            : role === "Student"
              ? "bottom-[74px] md:bottom-4"
              : "bottom-4",
        )}
      >
        <style>{`
          .global-phin-dock .phin-ease{transition-timing-function:cubic-bezier(.22,1,.36,1)}
          @media (prefers-reduced-motion:no-preference){
            .global-phin-dock .phin-float{animation:phin-global-bob 3.2s ease-in-out infinite}
            .global-phin-dock .phin-leap{animation:phin-global-leap .58s cubic-bezier(.22,1.25,.36,1)}
            .global-phin-dock .phin-ripple{animation:phin-global-ripple 3s ease-out infinite}
          }
          @keyframes phin-global-bob{
            0%,100%{transform:translateY(0px) rotate(-1.5deg)}
            50%{transform:translateY(-4.5px) rotate(2deg)}
          }
          @keyframes phin-global-leap{
            0%{transform:translateY(4px) rotate(3deg) scale(.97)}
            38%{transform:translateY(-11px) rotate(-10deg) scale(1.05)}
            75%{transform:translateY(1px) rotate(2deg) scale(.99)}
            100%{transform:translateY(0px) rotate(0deg) scale(1)}
          }
          @media (prefers-reduced-motion:no-preference){
            .global-phin-dock .phin-bubble-in{animation:phin-bubble-in .28s cubic-bezier(.22,1,.36,1)}
          }
          @keyframes phin-bubble-in{
            0%{opacity:0;transform:translateY(8px) scale(.96)}
            100%{opacity:1;transform:translateY(0) scale(1)}
          }
          @keyframes phin-global-ripple{
            0%{opacity:.65;transform:scale(.55)}
            100%{opacity:0;transform:scale(1.45)}
          }
        `}</style>

        {/* Incoming chat bubble (Messenger chat-head style) above Phin */}
        {!open && chatBubble && (
          <div
            role="status"
            aria-live="polite"
            className="phin-bubble-in pointer-events-auto relative mb-2 mr-1 w-[18rem] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface shadow-lg"
          >
            <button
              type="button"
              onClick={() => openChatFromBubble(chatBubble)}
              aria-label={t("chatBubbleOpen", {
                name: chatBubble.message.senderName,
              })}
              className="flex w-full cursor-pointer items-start gap-2.5 rounded-2xl p-3 pr-8 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
                {nameInitials(chatBubble.message.senderName)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">
                  {chatBubble.message.senderName}
                </span>
                {chatBubble.className ? (
                  <span className="block truncate text-[11px] text-ink-subtle">
                    {chatBubble.className}
                  </span>
                ) : null}
                <span className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                  {chatPreviewText(chatBubble.message) ?? (
                    <span className="inline-flex items-center gap-1">
                      <Paperclip aria-hidden="true" className="h-3 w-3" />
                      {t("attachmentPreview")}
                    </span>
                  )}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setChatBubble(null)}
              aria-label={t("chatBubbleDismiss")}
              className="absolute right-1.5 top-1.5 grid h-7 w-7 cursor-pointer place-items-center rounded-full text-ink-subtle transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <span
              aria-hidden="true"
              className="absolute -bottom-1.5 right-9 h-3 w-3 rotate-45 border-b border-r border-line bg-surface"
            />
          </div>
        )}

        {/* Swimming Phin Mascot — stays on TOP so clicking makes Phin glide UP while the panel unfurls DOWN */}
        <div
          className={cn(
            "phin-ease relative z-10 shrink-0 transition-transform duration-300",
            open ? "-mb-1.5 mr-2.5 scale-[0.92]" : "mb-0 mr-0 scale-100",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "phin-ripple pointer-events-none absolute -bottom-0.5 left-1/2 h-3 w-12 -translate-x-1/2 rounded-[50%] border-[1.5px] border-[var(--blue-300)] transition-opacity duration-200",
              open ? "opacity-0" : "opacity-100",
            )}
          />
          <button
            type="button"
            data-phin-launcher="true"
            onClick={handleToggleDolphin}
            aria-expanded={open}
            aria-controls={open ? "phin-speech" : undefined}
            aria-label={open ? t("closeMenu") : t("openMenu")}
            title={open ? t("closeMenu") : t("openMenu")}
            className="group pointer-events-auto relative block w-[68px] cursor-pointer rounded-full bg-transparent p-0 transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 sm:w-[74px]"
          >
            <span
              key={leapTick}
              className={cn("block", leapTick > 0 && "phin-leap")}
            >
              <span className="phin-float block">
                <span className="block -scale-x-100">
                  <DolphinMascot
                    swim
                    swimSpeed={swimSurge ? 1.65 : open ? 0.95 : 0.85}
                    pop
                    popSize="sm"
                    mood={effectiveMood}
                    size={74}
                    className="h-auto w-full"
                  />
                </span>
              </span>
            </span>

            {/* Live unread badge when closed */}
            {!open && totalUnread > 0 && (
              <span
                data-phin-unread-badge="true"
                className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold tabular-nums text-white ring-2 ring-surface"
              >
                {totalUnread > 9 ? "9+" : totalUnread}
              </span>
            )}
          </button>
        </div>

        {/* Unfolding Panel directly underneath Phin — smoothly unfurls DOWNWARD as Phin swims UP */}
        <div
          className={cn(
            "phin-ease grid origin-top transition-[grid-template-rows,opacity,transform] duration-300 motion-reduce:transition-none",
            open
              ? "pointer-events-auto grid-rows-[1fr] translate-y-0 opacity-100"
              : "pointer-events-none grid-rows-[0fr] -translate-y-2 opacity-0",
          )}
          aria-hidden={!open}
          inert={!open}
        >
          <div className="min-h-0 overflow-hidden p-0.5">
            <div
              id="phin-speech"
              data-phin-speech="true"
              role="dialog"
              aria-label={panelHeaderTitle}
              className={cn(
                "flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl transition-[width,height] duration-200",
                isChatSized
                  ? "h-[min(540px,calc(100dvh-160px))] w-[404px] max-w-[calc(100vw-1.5rem)] max-md:h-[min(480px,calc(100dvh-216px))]"
                  : view === "guide"
                    ? "max-h-[min(480px,calc(100dvh-160px))] w-[352px] max-w-[calc(100vw-1.5rem)] max-md:max-h-[min(420px,calc(100dvh-216px))]"
                    : "w-[332px] max-w-[calc(100vw-1.5rem)]",
              )}
            >
              {/* Panel Header */}
              <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-3">
                <div className="flex min-w-0 items-center gap-1.5">
                  {view !== "menu" && (
                    <button
                      type="button"
                      onClick={handleBack}
                      aria-label={t("back")}
                      title={t("back")}
                      className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  <span className="truncate text-[13px] font-semibold text-ink">
                    {panelHeaderTitle}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {view === "chat" &&
                    (showStudentMessenger || showMentorMessenger) && (
                      <button
                        type="button"
                        onClick={handleExpandFullChat}
                        aria-label={
                          role === "Mentor"
                            ? t("mentor.openFullQa")
                            : t("student.openFullChat")
                        }
                        title={
                          role === "Mentor"
                            ? t("mentor.openFullQa")
                            : t("student.openFullChat")
                        }
                        className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-brand-700"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label={t("closeMenu")}
                    title={t("closeMenu")}
                    className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* VIEW 1: Role-Tailored Quick Menu */}
              {view === "menu" && (
                <div className="max-h-[min(470px,calc(100dvh-180px))] overflow-y-auto p-2">
                  {/* Featured Primary Action per Role */}
                  {role === "Student" && !pageContext?.hideChatEntry && (
                    <button
                      type="button"
                      data-phin-action="message-mentor"
                      onClick={openChatFlow}
                      className="mb-1.5 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-brand-200/80 bg-brand-50/70 px-3 py-2.5 text-left transition-colors hover:bg-brand-50"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
                        <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">
                          {t("student.messageMentor")}
                        </span>
                        <span className="block truncate text-xs text-ink-muted">
                          {totalUnread > 0
                            ? t("student.unreadCount", { count: totalUnread })
                            : pageContext?.partnerName
                              ? `${pageContext.classNameLabel ? `${pageContext.classNameLabel} · ` : ""}${pageContext.partnerName}`
                              : inboxClasses.length > 0
                                ? t("student.classCount", {
                                    count: inboxClasses.length,
                                  })
                                : t("student.messageMentorHint")}
                        </span>
                      </span>
                      {totalUnread > 0 ? (
                        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
                          {totalUnread > 9 ? "9+" : totalUnread}
                        </span>
                      ) : (
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-ink-subtle"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  )}

                  {role === "Mentor" && !pageContext?.hideChatEntry && (
                    <button
                      type="button"
                      data-phin-action="mentor-qa"
                      onClick={openChatFlow}
                      className="mb-1.5 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-brand-200/80 bg-brand-50/70 px-3 py-2.5 text-left transition-colors hover:bg-brand-50"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
                        <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">
                          {t("mentor.studentQa")}
                        </span>
                        <span className="block truncate text-xs text-ink-muted">
                          {totalUnread > 0
                            ? t("student.unreadCount", { count: totalUnread })
                            : inboxClasses.length > 0
                              ? t("student.classCount", {
                                  count: inboxClasses.length,
                                })
                              : t("mentor.studentQaHint")}
                        </span>
                      </span>
                      {totalUnread > 0 ? (
                        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
                          {totalUnread > 9 ? "9+" : totalUnread}
                        </span>
                      ) : (
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-ink-subtle"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  )}

                  {hasAiAssistant && (
                    <button
                      type="button"
                      data-phin-action="class-assistant"
                      onClick={handleOpenClassAssistant}
                      className="mb-1.5 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-brand-200/80 bg-brand-50/70 px-3 py-2.5 text-left transition-colors hover:bg-brand-50"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
                        <Bot className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">
                          {t("assistant.title")}
                        </span>
                        <span className="block truncate text-xs text-ink-muted">
                          {t("assistant.hint")}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-ink-subtle"
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  {/* Contextual Student Guide Entry (Overview Agenda or Class Lesson Note) */}
                  {(hasStudentHomeGuide || hasStudentClassGuide) && (
                    <button
                      type="button"
                      data-phin-action="student-guide"
                      onClick={openGuideFlow}
                      className="mb-1.5 flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface-muted/50 px-3 py-2 text-left transition-colors hover:bg-surface-hover"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface text-brand-700">
                        <Lightbulb className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-ink">
                          {hasStudentHomeGuide
                            ? t("student.todayAgenda")
                            : t("student.classNote")}
                        </span>
                        <span className="block truncate text-xs text-ink-muted">
                          {hasStudentHomeGuide
                            ? pageContext?.agendaItems?.length
                              ? t("student.todayItems", {
                                  count: pageContext.agendaItems.length,
                                })
                              : pageContext?.freeText
                            : pageContext?.noteLine}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-ink-subtle"
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  {/* Role Quick Navigation Shortcuts */}
                  <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    {t("quickActions")}
                  </div>
                  <div className="space-y-0.5">
                    {shortcuts.map((item) => {
                      const Icon = item.icon;
                      const active = isShortcutActive(
                        location.pathname,
                        item.to,
                      );
                      return (
                        <button
                          key={item.to}
                          type="button"
                          onClick={() => handleShortcutClick(item.to)}
                          className={cn(
                            "flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-left text-[13px] transition-colors",
                            active
                              ? "bg-brand-50 font-semibold text-brand-700"
                              : "font-medium text-ink hover:bg-surface-hover",
                          )}
                        >
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0",
                              active ? "text-brand-700" : "text-ink-muted",
                            )}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {t(item.labelKey)}
                          </span>
                          {active && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* VIEW 2: Embedded Live Messenger Chat (Student & Mentor) */}
              {open && view === "chat" && canMessage && (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {showStudentMessenger ? (
                    <div className="min-h-0 flex-1 overflow-hidden">
                      <ClassQaPanel
                        variant="dock"
                        role="student"
                        classId={activeClassId}
                        partnerName={
                          activeClassMeta?.mentorName ||
                          pageContext?.partnerName
                        }
                        classNameLabel={
                          activeClassMeta?.className ||
                          pageContext?.classNameLabel
                        }
                      />
                    </div>
                  ) : showMentorMessenger ? (
                    <div className="min-h-0 flex-1 overflow-hidden">
                      <ClassQaPanel
                        variant="dock"
                        role="mentor"
                        classId={activeClassId}
                        studentId={selectedStudentId}
                        partnerName={activeMentorThread?.studentName}
                        classNameLabel={activeClassMeta?.className}
                      />
                    </div>
                  ) : showMentorThreads ? (
                    /* Mentor Step 2: Pick a student thread in the selected class */
                    <div className="flex min-h-0 flex-1 flex-col">
                      <div className="border-b border-line p-2.5">
                        <div className="relative">
                          <Search
                            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder={t("mentor.searchStudent")}
                            className="h-9 w-full rounded-xl border border-line bg-surface-muted/45 pl-8 pr-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                        {mentorThreadsQuery.isLoading ? (
                          <div className="space-y-2 p-2">
                            <div className="h-12 animate-pulse rounded-xl bg-surface-muted" />
                            <div className="h-12 animate-pulse rounded-xl bg-surface-muted" />
                            <div className="h-12 animate-pulse rounded-xl bg-surface-muted" />
                          </div>
                        ) : mentorThreadsQuery.isError ? (
                          <div className="p-3">
                            <ErrorState
                              error={mentorThreadsQuery.error}
                              onRetry={() => void mentorThreadsQuery.refetch()}
                            />
                          </div>
                        ) : filteredMentorThreads.length === 0 ? (
                          <div className="px-4 py-10 text-center text-xs text-ink-muted">
                            {t("mentor.noStudents")}
                          </div>
                        ) : (
                          filteredMentorThreads.map((thread) => (
                            <button
                              key={thread.studentId}
                              type="button"
                              onClick={() =>
                                setSelectedStudentId(thread.studentId)
                              }
                              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-hover"
                            >
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
                                {nameInitials(thread.studentName)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center justify-between gap-2">
                                  <span
                                    className={cn(
                                      "truncate text-[13px] text-ink",
                                      thread.unreadCount > 0
                                        ? "font-bold"
                                        : "font-semibold",
                                    )}
                                  >
                                    {thread.studentName}
                                  </span>
                                  {thread.lastMessageAt && (
                                    <span className="shrink-0 text-[11px] tabular-nums text-ink-subtle">
                                      {formatTime(thread.lastMessageAt)}
                                    </span>
                                  )}
                                </span>
                                <span className="mt-0.5 flex items-center justify-between gap-2">
                                  <span
                                    className={cn(
                                      "truncate text-xs",
                                      thread.unreadCount > 0
                                        ? "font-semibold text-ink"
                                        : "text-ink-muted",
                                    )}
                                  >
                                    {thread.lastMessagePreview ? (
                                      thread.lastMessagePreview
                                    ) : thread.lastHasAttachments ? (
                                      <span className="inline-flex items-center gap-1">
                                        <Paperclip className="h-3 w-3" />
                                        {t("attachmentPreview")}
                                      </span>
                                    ) : (
                                      thread.studentEmail
                                    )}
                                  </span>
                                  {thread.unreadCount > 0 && (
                                    <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold tabular-nums text-white">
                                      {thread.unreadCount > 9
                                        ? "9+"
                                        : thread.unreadCount}
                                    </span>
                                  )}
                                </span>
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Class Picker (Student or Mentor with multiple classes) */
                    <div className="min-h-0 flex-1 overflow-y-auto p-2">
                      {inboxQuery.isLoading ? (
                        <div className="space-y-2 p-1">
                          <div className="h-14 animate-pulse rounded-xl bg-surface-muted" />
                          <div className="h-14 animate-pulse rounded-xl bg-surface-muted" />
                        </div>
                      ) : inboxQuery.isError ? (
                        <div className="p-2">
                          <ErrorState
                            error={inboxQuery.error}
                            onRetry={() => void inboxQuery.refetch()}
                          />
                        </div>
                      ) : inboxClasses.length === 0 ? (
                        <div className="px-4 py-12 text-center text-xs text-ink-muted">
                          {role === "Mentor"
                            ? t("mentor.noClasses")
                            : t("student.noClasses")}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {inboxClasses.map((cls) => (
                            <button
                              key={cls.classId}
                              type="button"
                              onClick={() => {
                                setSelectedClassId(cls.classId);
                                setSelectedStudentId(null);
                              }}
                              className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line/70 bg-surface px-3 py-2.5 text-left transition-colors hover:border-brand-300 hover:bg-surface-hover"
                            >
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
                                {nameInitials(
                                  role === "Student"
                                    ? cls.mentorName || cls.className
                                    : cls.className,
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center justify-between gap-2">
                                  <span
                                    className={cn(
                                      "truncate text-[13px] text-ink",
                                      cls.unreadCount > 0
                                        ? "font-bold"
                                        : "font-semibold",
                                    )}
                                  >
                                    {cls.className}
                                  </span>
                                  {cls.lastMessageAt && (
                                    <span className="shrink-0 text-[11px] tabular-nums text-ink-subtle">
                                      {formatTime(cls.lastMessageAt)}
                                    </span>
                                  )}
                                </span>
                                <span className="mt-0.5 block truncate text-xs text-ink-muted">
                                  {role === "Student" && cls.mentorName
                                    ? `${cls.mentorName}${cls.lastMessagePreview ? ` · ${cls.lastMessagePreview}` : ""}`
                                    : cls.lastMessagePreview
                                      ? `${cls.lastStudentName ? `${cls.lastStudentName}: ` : ""}${cls.lastMessagePreview}`
                                      : cls.lastHasAttachments
                                        ? t("attachmentPreview")
                                        : t("student.startChatHint")}
                                </span>
                              </span>
                              {cls.unreadCount > 0 ? (
                                <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
                                  {cls.unreadCount > 9 ? "9+" : cls.unreadCount}
                                </span>
                              ) : (
                                <ChevronRight
                                  className="h-4 w-4 shrink-0 text-ink-subtle"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 3: Contextual Student Guide / Today's Schedule */}
              {open && view === "guide" && (
                <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
                  {hasStudentHomeGuide && pageContext ? (
                    <div className="space-y-3">
                      {tipIndex >= 0 && pageContext.tips?.length ? (
                        <div className="rounded-xl border border-line bg-surface-muted/45 p-3">
                          <p className="text-xs font-semibold text-brand-700">
                            {tHome("phinTipLabel")}
                          </p>
                          <p className="mt-1 text-[13px] leading-relaxed text-ink">
                            {
                              pageContext.tips[
                                tipIndex % pageContext.tips.length
                              ]
                            }
                          </p>
                        </div>
                      ) : (
                        <>
                          <div>
                            <p className="text-sm font-bold text-ink">
                              {tHome("welcomeHello", {
                                name: pageContext.greetingName || "",
                              })}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              {tHome("welcomeToday")}
                            </p>
                          </div>
                          {pageContext.agendaItems &&
                          pageContext.agendaItems.length > 0 ? (
                            <ul className="m-0 grid list-none gap-1.5 p-0">
                              {pageContext.agendaItems
                                .slice(0, 4)
                                .map((item) => (
                                  <li key={item.key}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpen(false);
                                        item.onOpen();
                                      }}
                                      title={item.label}
                                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-line/70 bg-surface-muted/40 px-2.5 py-2 text-left transition-colors hover:bg-surface-hover"
                                    >
                                      <span
                                        className={cn(
                                          "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
                                          item.kind === "lesson"
                                            ? "bg-brand-600 text-white"
                                            : "bg-amber-50 text-amber-700",
                                        )}
                                      >
                                        {item.kind === "lesson" ? (
                                          <Video className="h-3.5 w-3.5" />
                                        ) : (
                                          <BookOpen className="h-3.5 w-3.5" />
                                        )}
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        <span className="block text-[11px] font-bold tabular-nums text-brand-700">
                                          {item.time}
                                        </span>
                                        <span className="block truncate text-[13px] text-ink">
                                          {item.label}
                                        </span>
                                      </span>
                                    </button>
                                  </li>
                                ))}
                            </ul>
                          ) : (
                            <p className="rounded-xl border border-line bg-surface-muted/40 p-3 text-xs leading-relaxed text-ink-muted">
                              {pageContext.freeText}
                            </p>
                          )}
                        </>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {pageContext.primaryAction && tipIndex < 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              pageContext.primaryAction?.onClick();
                            }}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700"
                          >
                            {pageContext.primaryAction.icon}
                            <span className="max-w-[11rem] truncate">
                              {pageContext.primaryAction.label}
                            </span>
                          </button>
                        )}
                        {pageContext.tips && pageContext.tips.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setTipIndex((i) => i + 1)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                          >
                            <Lightbulb className="h-3.5 w-3.5" />
                            {tipIndex >= 0
                              ? tHome("phinAnotherTip")
                              : tHome("phinTip")}
                          </button>
                        )}
                        {tipIndex >= 0 && (
                          <button
                            type="button"
                            onClick={() => setTipIndex(-1)}
                            className="inline-flex h-8 cursor-pointer items-center rounded-lg px-2 text-xs font-semibold text-ink-muted hover:bg-surface-hover"
                          >
                            {tHome("phinBack")}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : hasStudentClassGuide && pageContext ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-line bg-surface-muted/45 p-3">
                        <p className="text-xs font-semibold text-brand-700">
                          {tGuide("label")}
                        </p>
                        <p className="mt-1 text-[13px] leading-relaxed text-ink">
                          {showClassTip && pageContext.tipText
                            ? pageContext.tipText
                            : pageContext.noteLine}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {pageContext.primaryAction && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              pageContext.primaryAction?.onClick();
                            }}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700"
                          >
                            {pageContext.primaryAction.icon}
                            {pageContext.primaryAction.label}
                          </button>
                        )}
                        {pageContext.tipText && (
                          <button
                            type="button"
                            onClick={() => setShowClassTip((v) => !v)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                          >
                            <Lightbulb className="h-3.5 w-3.5" />
                            {showClassTip
                              ? tGuide("backToNote")
                              : tGuide("tip")}
                          </button>
                        )}
                        {steps.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              setWalkthroughStep(0);
                            }}
                            className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-muted hover:bg-surface-hover hover:text-ink"
                          >
                            {tGuide("replay")}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
