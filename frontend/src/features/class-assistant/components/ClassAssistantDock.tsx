import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Columns2,
  GraduationCap,
  History,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { LoadingState } from "@/components/common/AsyncStates";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { Badge } from "@/components/ui";
import {
  readNumericLayoutPreference,
  writeNumericLayoutPreference,
} from "@/shared/ui/layoutPreferences";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useLanguage, useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import "../styles/assistantMotion.css";
import { classAssistantKeys } from "../api/classAssistantKeys";
import { useClassAssistant } from "../hooks/useClassAssistant";
import { useClassAssistantState } from "../state/ClassAssistantStateProvider";
import AssistantComposer, {
  type AssistantComposerHandle,
} from "./AssistantComposer";
import AssistantReviewCard from "./AssistantReviewCard";
import InlineDraftSummaryCard from "./InlineDraftSummaryCard";
import type { AssistantLinks } from "./draftCardParts";
import type { ClassAssistantDraftEdit, DraftTarget } from "../types";
import AssistantHistoryList from "./AssistantHistoryList";
import AssistantMessageList from "./AssistantMessageList";

const NOT_CONFIGURED = "ASSISTANT_NOT_CONFIGURED";

/** Starters on the empty state, in two groups; `direct` sends at once, the others fill the composer so each <…> can be replaced. */
const QUICK_START_GROUPS = [
  {
    id: "create",
    starters: [
      { key: "createClass", icon: GraduationCap, direct: false },
      { key: "createAll", icon: Layers, direct: false },
    ],
  },
  {
    id: "lookup",
    starters: [
      { key: "classInfo", icon: Search, direct: false },
      { key: "mentorSchedule", icon: CalendarDays, direct: false },
      { key: "mentorFree", icon: Clock, direct: false },
      { key: "freeMentors", icon: Users, direct: false },
      { key: "openCourses", icon: BookOpen, direct: true },
    ],
  },
] as const;

const CLASS_ASSISTANT_WIDTH_KEY = "helix.ui.classAssistant.width";
const MIN_DOCK_WIDTH = 390;
const MAX_DOCK_WIDTH = 960;
const DEFAULT_DOCK_WIDTH = 440;
const EXPANDED_DOCK_WIDTH = 740;
const SPLIT_DOCK_WIDTH = 880;
const SPLIT_THRESHOLD = 780;

function maxAllowedWidth(): number {
  if (typeof window === "undefined") return MAX_DOCK_WIDTH;
  return Math.max(
    MIN_DOCK_WIDTH,
    Math.min(MAX_DOCK_WIDTH, window.innerWidth - 32),
  );
}

function clampDockWidth(value: number): number {
  return Math.round(
    Math.max(MIN_DOCK_WIDTH, Math.min(maxAllowedWidth(), value)),
  );
}

const headerActionBtn =
  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40";

const headerIconBtn =
  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Docked AI academic assistant for Coordinators & Admins.
 * Supports smooth single-pane Chat <-> Full-Height Draft Inspector slide transitions on compact/mobile
 * and a side-by-side Split Workspace on expanded desktop viewports, with zero nested scrollbars and
 * continuous post-creation chat + direct record editing.
 */
export default function ClassAssistantDock({
  links,
  onCreated,
  hideLauncher = false,
}: {
  links: AssistantLinks;
  onCreated?: (kind: DraftTarget, id: number) => void;
  /** When true, the dock is launched from the unified global Phin dolphin instead of its own floating button. */
  hideLauncher?: boolean;
}) {
  const { t } = useTranslation("classAssistant");
  const language = useLanguage();
  const queryClient = useQueryClient();
  const { open, setOpen, view, setView } = useClassAssistantState();
  const assistant = useClassAssistant(language);
  const panelRef = useRef<HTMLElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<AssistantComposerHandle>(null);
  const wasOpen = useRef(open);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const [dockWidth, setDockWidth] = useState<number>(() =>
    readNumericLayoutPreference(
      CLASS_ASSISTANT_WIDTH_KEY,
      DEFAULT_DOCK_WIDTH,
      MIN_DOCK_WIDTH,
      MAX_DOCK_WIDTH,
    ),
  );
  const [windowWidth, setWindowWidth] = useState<number>(() =>
    typeof window === "undefined" ? 1440 : window.innerWidth,
  );
  const [resizing, setResizing] = useState(false);
  const [reviewPinnedId, setReviewPinnedId] = useState<number | null>(null);
  const [mentorPickerOpen, setMentorPickerOpen] = useState(false);
  const cardEditRef = useRef(false);

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
      if (dragFrameRef.current !== null)
        cancelAnimationFrame(dragFrameRef.current);
    },
    [],
  );

  useEffect(() => {
    if (open) panelRef.current?.focus();
    else if (wasOpen.current) launcherRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const completed = assistant.status === "Completed";
  const hasCreatedAnything = Boolean(
    assistant.createdClassId ||
      assistant.createdCourseId ||
      assistant.createdProgramId,
  );
  // After creating a class/course/program, keep the conversation alive so the user can edit or continue!
  const composerLocked =
    assistant.error?.code === NOT_CONFIGURED ||
    (completed && !hasCreatedAnything);
  const drafting = !completed;
  const busy = assistant.sending || assistant.confirming;
  const notConfigured = assistant.error?.code === NOT_CONFIGURED;
  const errorText = assistant.error ? getErrorMessage(assistant.error) : "";

  const hasReviewableDraft = Boolean(
    drafting &&
      assistant.latestPayload &&
      !assistant.awaiting &&
      (assistant.latestPayload.canConfirm ||
        (assistant.conversationId !== null &&
          reviewPinnedId === assistant.conversationId)),
  );

  const canSplitOnScreen = windowWidth >= 1024;
  const isSplitMode = Boolean(
    hasReviewableDraft &&
      canSplitOnScreen &&
      dockWidth >= SPLIT_THRESHOLD &&
      view !== "history",
  );

  // If the user is on the standalone "draft" slide-over view and the draft disappears (e.g. confirmed or reset), return to chat cleanly.
  useEffect(() => {
    if (view === "draft" && !hasReviewableDraft) {
      setView("chat");
    }
  }, [view, hasReviewableDraft, setView]);

  if (!open) {
    if (hideLauncher) return null;
    return (
      <button
        ref={launcherRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("launcher")}
        title={t("launcher")}
        className="group fixed bottom-5 right-5 z-[65] inline-flex h-[52px] w-[52px] cursor-pointer items-center justify-center rounded-2xl border border-line bg-surface text-ink shadow-xl transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 max-md:bottom-[84px] max-md:right-4"
      >
        <DolphinMascot
          size={32}
          pop
          className="transition-transform duration-200 group-hover:scale-105"
        />
      </button>
    );
  }

  const showEmpty =
    view === "chat" &&
    !assistant.loading &&
    assistant.messages.length === 0 &&
    !assistant.pending;

  const startNew = () => {
    setReviewPinnedId(null);
    assistant.startNew();
    setView("chat");
  };

  const forgetDeleted = (id: number) => {
    if (id !== assistant.conversationId) return;
    setReviewPinnedId(null);
    queryClient.removeQueries({
      queryKey: classAssistantKeys.conversation(id),
    });
    assistant.startNew();
  };

  const confirmDraft = async () => {
    setReviewPinnedId(null);
    const result = await assistant.confirmDraft();
    if (result) {
      setView("chat");
      onCreated?.(result.kind, result.id);
    }
  };

  const handleReviewEdit = async (edit: ClassAssistantDraftEdit) => {
    const isReask = Boolean(
      edit.reaskCourse || edit.reaskProgram || edit.backToStep,
    );
    setReviewPinnedId(isReask ? null : assistant.conversationId);
    if (isReask) setView("chat");
    cardEditRef.current = true;
    return assistant.editDraft(edit);
  };

  const openDraftInspector = () => {
    if (!hasReviewableDraft) return;
    if (isSplitMode) return;
    setView("draft");
  };

  const openSplitWorkspace = () => {
    const target = clampDockWidth(SPLIT_DOCK_WIDTH);
    setDockWidth(target);
    writeNumericLayoutPreference(CLASS_ASSISTANT_WIDTH_KEY, target);
    setView("chat");
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = dockWidth;
    let latest = startWidth;
    setResizing(true);

    const applyFrame = () => {
      dragFrameRef.current = null;
      panelRef.current?.style.setProperty("--assistant-width", `${latest}px`);
    };
    const onMove = (moveEvent: PointerEvent) => {
      latest = clampDockWidth(startWidth + (startX - moveEvent.clientX));
      if (dragFrameRef.current === null)
        dragFrameRef.current = requestAnimationFrame(applyFrame);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (dragFrameRef.current !== null) {
        cancelAnimationFrame(dragFrameRef.current);
        dragFrameRef.current = null;
      }
      dragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      panelRef.current?.style.setProperty("--assistant-width", `${latest}px`);
      setResizing(false);
      setDockWidth(latest);
      writeNumericLayoutPreference(CLASS_ASSISTANT_WIDTH_KEY, latest);
    };
    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const onResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === "ArrowLeft") next = clampDockWidth(dockWidth + 24);
    else if (event.key === "ArrowRight") next = clampDockWidth(dockWidth - 24);
    else if (event.key === "Home") next = MIN_DOCK_WIDTH;
    else if (event.key === "End") next = maxAllowedWidth();
    if (next === null) return;
    event.preventDefault();
    setDockWidth(next);
    writeNumericLayoutPreference(CLASS_ASSISTANT_WIDTH_KEY, next);
  };

  const isExpanded = dockWidth >= 640;
  const toggleExpand = () => {
    const expandedTarget =
      hasReviewableDraft && canSplitOnScreen
        ? SPLIT_DOCK_WIDTH
        : EXPANDED_DOCK_WIDTH;
    const target = isExpanded
      ? DEFAULT_DOCK_WIDTH
      : clampDockWidth(expandedTarget);
    setDockWidth(target);
    writeNumericLayoutPreference(CLASS_ASSISTANT_WIDTH_KEY, target);
    if (!isExpanded && hasReviewableDraft && canSplitOnScreen) {
      setView("chat");
    }
  };

  const payload = assistant.latestPayload;
  const draftBannerTitle = payload
    ? payload.target === "Program" && !payload.isBundle
      ? (payload.program?.name ?? t("draft.programTitle"))
      : payload.target === "Course" && !payload.isBundle
        ? (payload.course?.name ?? t("draft.courseTitle"))
        : (payload.draft.name ?? t("review.sectionClass"))
    : "";
  const draftHasBlocking = Boolean(payload?.notices?.some((n) => n.blocking));
  const draftMissingMentor = Boolean(
    payload &&
      payload.target === "Class" &&
      payload.canConfirm &&
      !payload.draft.mentorId &&
      !payload.draft.mentorDeferred,
  );
  const draftBadgeTone = draftHasBlocking
    ? "danger"
    : draftMissingMentor
      ? "warning"
      : payload?.canConfirm
        ? "success"
        : "info";
  const draftBadgeLabel = draftHasBlocking
    ? t("draft.badgeNeedsFix")
    : draftMissingMentor
      ? t("draft.badgeNoMentor")
      : payload?.canConfirm
        ? t("draft.badgeReady")
        : t("draft.badgeDrafting");

  const headerTitle =
    view === "history"
      ? t("history.title")
      : view === "draft" && !isSplitMode
        ? t("header.draftTitle")
        : t("title");

  const showBackButton =
    view === "history" || (view === "draft" && !isSplitMode);

  const handlePostCreateAction = (prompt: string, direct = false) => {
    if (direct) {
      cardEditRef.current = false;
      setReviewPinnedId(null);
      void assistant.send(prompt);
    } else {
      composerRef.current?.fill(prompt);
    }
  };

  const chatPane = (
    <div className="assistant-view-left flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Compact Sticky Draft Bar (replaces buried bottom card; lets user jump to full Draft Inspector anytime) */}
      {hasReviewableDraft && !isSplitMode && payload ? (
        <div className="assistant-banner-in flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface-muted/55 px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <ClipboardCheck
              size={14}
              aria-hidden="true"
              className="shrink-0 text-brand-600"
            />
            <span className="min-w-0 truncate text-xs font-semibold text-ink">
              {draftBannerTitle}
            </span>
            <Badge tone={draftBadgeTone} className="shrink-0">
              {draftBadgeLabel}
            </Badge>
          </div>
          <button
            type="button"
            onClick={openDraftInspector}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-line-dark bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition-all hover:border-brand-400 hover:bg-surface-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            {t("header.viewDraft")}
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {assistant.loading ? (
        <div className="flex flex-1 items-center justify-center bg-surface">
          <LoadingState label={t("loading")} />
        </div>
      ) : showEmpty ? (
        <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto overscroll-contain bg-surface px-4 pb-3 pt-6">
          <div className="mx-auto my-auto flex w-full max-w-md flex-col items-start gap-2 py-2">
            <DolphinMascot size={36} mood="happy" />
            <h3 className="m-0 text-base font-semibold tracking-tight text-ink">
              {t("empty.title")}
            </h3>
            <p className="m-0 text-sm leading-relaxed text-ink-muted">
              {t("empty.description")}
            </p>
          </div>

          <div className="mx-auto mt-4 w-full max-w-md space-y-3">
            {QUICK_START_GROUPS.map((group) => (
              <div key={group.id} className="space-y-2">
                <p className="m-0 text-xs font-medium text-ink-muted">
                  {t(`empty.groups.${group.id}`)}
                </p>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {group.starters.map(({ key, icon: Icon, direct }, idx) => {
                    const prompt = t(`empty.chips.${key}.prompt`);
                    return (
                      <li
                        key={key}
                        className="assistant-chip-in"
                        style={{ animationDelay: `${idx * 40}ms` }}
                      >
                        <button
                          type="button"
                          disabled={busy || notConfigured}
                          onClick={() => {
                            if (direct) {
                              cardEditRef.current = false;
                              setReviewPinnedId(null);
                              void assistant.send(prompt);
                            } else {
                              composerRef.current?.fill(prompt);
                            }
                          }}
                          className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition-all hover:border-brand-300 hover:bg-surface-hover active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span
                            aria-hidden="true"
                            className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-muted text-ink-muted transition-colors group-hover:bg-brand-50 group-hover:text-brand-700"
                          >
                            <Icon size={15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-ink">
                              {t(`empty.chips.${key}.label`)}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-ink-muted">
                              {prompt}
                            </span>
                          </span>
                          <ArrowUpRight
                            size={14}
                            aria-hidden="true"
                            className="shrink-0 text-ink-subtle opacity-0 transition-opacity group-hover:opacity-100"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <AssistantMessageList
          messages={assistant.messages}
          pending={assistant.pending}
          liveSteps={assistant.liveSteps}
          stepsByMessageId={assistant.stepsByMessageId}
          sending={assistant.sending}
          drafting={drafting}
          busy={busy}
          ratingIds={assistant.ratingIds}
          retryTarget={assistant.retryTarget}
          links={links}
          createdClassRemoved={assistant.createdClassRemoved}
          createdProgramRemoved={assistant.createdProgramRemoved}
          createdCourseRemoved={assistant.createdCourseRemoved}
          hideMentorChoices={mentorPickerOpen && isSplitMode}
          hideReviewNoticeChoices={isSplitMode}
          suppressReplyScroll={cardEditRef}
          onChoice={(choice) => {
            cardEditRef.current = false;
            setReviewPinnedId(null);
            void assistant.applyChoice(choice);
          }}
          onRetry={(message) => {
            cardEditRef.current = false;
            void assistant.retry(message);
          }}
          onRate={(message, rating) => void assistant.rate(message, rating)}
          onPostCreateAction={handlePostCreateAction}
          footer={
            hasReviewableDraft && !isSplitMode && payload ? (
              <InlineDraftSummaryCard
                payload={payload}
                busy={busy}
                confirming={assistant.confirming}
                onInspect={openDraftInspector}
                onConfirm={() => void confirmDraft()}
              />
            ) : null
          }
        />
      )}

      <AssistantComposer
        ref={composerRef}
        busy={busy}
        locked={composerLocked}
        lockedHint={
          completed && !hasCreatedAnything
            ? t("composer.completedHint")
            : undefined
        }
        placeholderOverride={
          hasCreatedAnything && !hasReviewableDraft
            ? t("composer.postCreatePlaceholder")
            : undefined
        }
        onStop={assistant.stoppable ? assistant.stop : undefined}
        onSend={(text) => {
          cardEditRef.current = false;
          setReviewPinnedId(null);
          return assistant.send(text);
        }}
      />
    </div>
  );

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      aria-label={t("title")}
      onKeyDown={(event) => {
        if (
          event.key !== "Escape" ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !assistant.stoppable
        )
          return;
        event.preventDefault();
        assistant.stop();
      }}
      style={{ "--assistant-width": `${dockWidth}px` } as CSSProperties}
      className={cn(
        "assistant-dock-enter fixed bottom-4 right-4 z-[65] flex h-[min(720px,calc(100dvh-84px))] min-h-[380px] w-[440px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl outline-none transition-[width] duration-300 ease-out md:w-[var(--assistant-width)]",
        resizing && "select-none transition-none",
        "max-md:inset-0 max-md:z-[70] max-md:h-dvh max-md:min-h-0 max-md:w-full max-md:max-w-none max-md:rounded-none max-md:border-0",
      )}
    >
      {/* Left-edge drag resizer (desktop) */}
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={t("header.resize")}
        aria-valuenow={dockWidth}
        aria-valuemin={MIN_DOCK_WIDTH}
        aria-valuemax={MAX_DOCK_WIDTH}
        onPointerDown={startResize}
        onKeyDown={onResizeKeyDown}
        className="group absolute bottom-0 left-0 top-0 z-10 flex w-2.5 -translate-x-1 cursor-ew-resize touch-none items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 max-md:hidden"
      >
        <span
          aria-hidden="true"
          className={cn(
            "h-10 w-1 rounded-full transition-colors duration-150",
            resizing
              ? "bg-brand-600"
              : "bg-transparent group-hover:bg-brand-400/80 group-focus-visible:bg-brand-500",
          )}
        />
      </div>

      {/* Fixed clean header (48px) */}
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line bg-surface px-3.5">
        {showBackButton ? (
          <button
            type="button"
            onClick={() => setView("chat")}
            aria-label={t("header.back")}
            title={t("header.back")}
            className={cn(headerIconBtn, "-ml-1")}
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="grid size-7 shrink-0 place-items-center"
          >
            <DolphinMascot size={22} />
          </span>
        )}
        <h2 className="m-0 mr-auto min-w-0 truncate text-sm font-semibold tracking-tight text-ink">
          {headerTitle}
        </h2>

        {view === "draft" && !isSplitMode && canSplitOnScreen ? (
          <button
            type="button"
            onClick={openSplitWorkspace}
            aria-label={t("header.splitDraft")}
            title={t("header.splitDraft")}
            className={headerIconBtn}
          >
            <Columns2 size={15} aria-hidden="true" />
          </button>
        ) : null}

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            assistant.cancelOpen();
            setView(view === "history" ? "chat" : "history");
          }}
          aria-pressed={view === "history"}
          title={t("header.history")}
          className={cn(
            headerActionBtn,
            view === "history" && "bg-surface-muted text-ink",
          )}
        >
          <History size={15} aria-hidden="true" />
          <span className="hidden sm:inline">{t("header.history")}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={startNew}
          title={t("header.new")}
          className={headerActionBtn}
        >
          <Plus size={15} aria-hidden="true" />
          <span className="hidden sm:inline">{t("header.new")}</span>
        </button>

        <button
          type="button"
          onClick={toggleExpand}
          aria-label={isExpanded ? t("header.collapse") : t("header.expand")}
          title={isExpanded ? t("header.collapse") : t("header.expand")}
          aria-pressed={isExpanded}
          className={cn(headerIconBtn, "max-md:hidden")}
        >
          {isExpanded ? (
            <Minimize2 size={15} aria-hidden="true" />
          ) : (
            <Maximize2 size={15} aria-hidden="true" />
          )}
        </button>

        <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line" />

        <button
          type="button"
          onClick={() => {
            assistant.cancelOpen();
            setOpen(false);
          }}
          aria-label={t("header.close")}
          title={t("header.close")}
          className={headerIconBtn}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      {/* Top error banner */}
      {errorText ? (
        <div
          role="alert"
          className="assistant-banner-in flex shrink-0 items-start gap-2.5 border-b border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700"
        >
          <AlertTriangle
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          <p className="m-0 min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed">
            {errorText}
          </p>
          {notConfigured ? null : (
            <button
              type="button"
              onClick={assistant.clearError}
              aria-label={t("header.dismissError")}
              className="shrink-0 cursor-pointer rounded-md p-0.5 text-rose-700 transition-colors hover:bg-rose-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      ) : null}

      {/* Main body: History | Full-Height Slide-Over Draft | Side-by-Side Split (Desktop) | Chat */}
      {view === "history" ? (
        <div className="assistant-view-right flex min-h-0 flex-1 flex-col">
          <AssistantHistoryList
            currentId={assistant.conversationId}
            onOpen={(id) => {
              setReviewPinnedId(null);
              void assistant.open(id);
            }}
            onDeleted={forgetDeleted}
          />
        </div>
      ) : view === "draft" && !isSplitMode && hasReviewableDraft && payload ? (
        <div className="assistant-view-right flex min-h-0 flex-1 flex-col">
          <AssistantReviewCard
            variant="panel"
            payload={payload}
            conversationId={assistant.conversationId}
            language={language}
            busy={busy}
            confirming={assistant.confirming}
            onEdit={handleReviewEdit}
            onConfirm={() => void confirmDraft()}
            onMentorPickerChange={setMentorPickerOpen}
          />
        </div>
      ) : isSplitMode && payload ? (
        <div className="flex min-h-0 flex-1">
          {chatPane}
          <aside className="assistant-view-right flex min-h-0 w-[405px] shrink-0 flex-col border-l border-line bg-surface">
            <AssistantReviewCard
              variant="panel"
              payload={payload}
              conversationId={assistant.conversationId}
              language={language}
              busy={busy}
              confirming={assistant.confirming}
              onEdit={handleReviewEdit}
              onConfirm={() => void confirmDraft()}
              onMentorPickerChange={setMentorPickerOpen}
            />
          </aside>
        </div>
      ) : (
        chatPane
      )}
    </section>
  );
}
