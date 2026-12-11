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
  History,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { LoadingState } from "@/components/common/AsyncStates";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import {
  readNumericLayoutPreference,
  writeNumericLayoutPreference,
} from "@/shared/ui/layoutPreferences";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useLanguage, useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { classAssistantKeys } from "../api/classAssistantKeys";
import { useClassAssistant } from "../hooks/useClassAssistant";
import { useClassAssistantState } from "../state/ClassAssistantStateProvider";
import AssistantComposer, {
  type AssistantComposerHandle,
} from "./AssistantComposer";
import AssistantReviewCard from "./AssistantReviewCard";
import type { AssistantLinks } from "./draftCardParts";
import type { ClassAssistantDraftEdit, DraftTarget } from "../types";
import AssistantHistoryList from "./AssistantHistoryList";
import AssistantMessageList from "./AssistantMessageList";

const NOT_CONFIGURED = "ASSISTANT_NOT_CONFIGURED";
/** Starters on the empty state; each one fills the composer, none sends. */
const QUICK_START_GROUPS = [
  { id: "create", icon: Layers, chips: ["createClass", "createAll"] },
  {
    id: "lookup",
    icon: Search,
    chips: [
      "classInfo",
      "mentorSchedule",
      "mentorFree",
      "freeMentors",
      "openCourses",
    ],
  },
] as const;
const CLASS_ASSISTANT_WIDTH_KEY = "helix.ui.classAssistant.width";
const MIN_DOCK_WIDTH = 400;
const MAX_DOCK_WIDTH = 860;
const DEFAULT_DOCK_WIDTH = 460;
const EXPANDED_DOCK_WIDTH = 760;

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

const headerButton =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-ink-muted transition-all duration-150 hover:bg-brand-100/70 hover:text-brand-900 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Floating chat for creating a class. It makes no request while it is closed, and keeps its open/view/conversation
 * state in the provider at the application root, so it survives a change of page.
 */
export default function ClassAssistantDock({
  links,
  onCreated,
}: {
  links: AssistantLinks;
  onCreated?: (kind: DraftTarget, id: number) => void;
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
  const [resizing, setResizing] = useState(false);
  const [reviewPinnedId, setReviewPinnedId] = useState<number | null>(null);
  // The review card is choosing a mentor: the same buttons are not drawn a second time in the chat log.
  const [mentorPickerOpen, setMentorPickerOpen] = useState(false);
  // True from a review-card edit until the next chat action: the replies it writes must not scroll the message list.
  const cardEditRef = useRef(false);

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
      if (dragFrameRef.current !== null)
        cancelAnimationFrame(dragFrameRef.current);
    },
    [],
  );

  // Keyboard users land in the panel when it opens and return to the launcher when it closes.
  useEffect(() => {
    if (open) panelRef.current?.focus();
    else if (wasOpen.current) launcherRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!open)
    return (
      <button
        ref={launcherRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("launcher")}
        title={t("launcher")}
        className="group fixed bottom-6 right-6 z-50 inline-flex h-14 w-14 cursor-pointer items-center justify-center rounded-2xl hero-blue text-white shadow-[0_12px_28px_rgb(11_111_187_/_0.32)] ring-1 ring-white/25 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_34px_rgb(11_111_187_/_0.42)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 max-md:bottom-[84px] max-md:right-4"
      >
        <DolphinMascot
          size={34}
          pop
          className="transition-transform duration-200 group-hover:scale-105"
        />
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full border border-brand-200 bg-white text-brand-700 shadow-xs"
        >
          <Sparkles size={11} />
        </span>
      </button>
    );

  const completed = assistant.status === "Completed";
  const drafting = !completed;
  const busy = assistant.sending || assistant.confirming;
  const notConfigured = assistant.error?.code === NOT_CONFIGURED;
  const errorText = assistant.error ? getErrorMessage(assistant.error) : "";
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
    if (result) onCreated?.(result.kind, result.id);
  };

  const handleReviewEdit = async (edit: ClassAssistantDraftEdit) => {
    // reaskMentor keeps the card: its own mentor picker shows the suggestions.
    const isReask = Boolean(
      edit.reaskCourse || edit.reaskProgram || edit.backToStep,
    );
    setReviewPinnedId(isReask ? null : assistant.conversationId);
    cardEditRef.current = true;
    return assistant.editDraft(edit);
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = dockWidth;
    let latest = startWidth;
    setResizing(true);

    // While dragging, the width goes straight to the panel's CSS variable, one write per frame: React state (and the
    // whole message list) is only updated once, when the drag ends.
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
      // Same value React will render next; written here too in case it equals the state and React skips the update.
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
    const target = isExpanded
      ? DEFAULT_DOCK_WIDTH
      : clampDockWidth(EXPANDED_DOCK_WIDTH);
    setDockWidth(target);
    writeNumericLayoutPreference(CLASS_ASSISTANT_WIDTH_KEY, target);
  };

  const showReviewCard = Boolean(
    drafting &&
      assistant.latestPayload &&
      !assistant.awaiting &&
      (assistant.latestPayload.canConfirm ||
        (assistant.conversationId !== null &&
          reviewPinnedId === assistant.conversationId)),
  );

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      aria-label={t("title")}
      onKeyDown={(event) => {
        // Escape stops a running turn. Closing the panel never does.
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
        "fixed bottom-6 right-6 z-50 flex h-[min(690px,calc(100dvh-48px))] w-[440px] md:w-[var(--assistant-width)] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[22px] border border-brand-200/80 bg-white shadow-[0_20px_50px_rgb(8_46_79_/_0.18)] ring-1 ring-brand-950/[0.04] outline-none motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150",
        resizing && "select-none transition-none",
        // Full screen on a phone: above the app header, below the dialogs opened from inside the panel.
        "max-md:inset-0 max-md:z-[70] max-md:h-auto max-md:w-auto max-md:max-w-none max-md:rounded-none max-md:border-0 max-md:ring-0",
      )}
    >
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
      <header className="dashboard-hero-surface flex items-center gap-1.5 border-b border-brand-100/90 px-3.5 py-2.5">
        <h2 className="m-0 mr-auto flex min-w-0 items-center gap-2.5 text-sm font-extrabold tracking-tight text-brand-950">
          <span
            aria-hidden="true"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-brand-200/80 bg-white shadow-[0_2px_6px_rgb(13_121_199_/_0.08)]"
          >
            <DolphinMascot size={22} />
          </span>
          <span className="truncate">
            {view === "history" ? t("history.title") : t("title")}
          </span>
        </h2>
        <button
          type="button"
          onClick={toggleExpand}
          aria-label={isExpanded ? t("header.collapse") : t("header.expand")}
          title={isExpanded ? t("header.collapse") : t("header.expand")}
          aria-pressed={isExpanded}
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-xl text-ink-muted transition-colors hover:bg-brand-100/70 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 max-md:hidden"
        >
          {isExpanded ? (
            <Minimize2 size={15} aria-hidden="true" />
          ) : (
            <Maximize2 size={15} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            assistant.cancelOpen();
            setView(view === "history" ? "chat" : "history");
          }}
          aria-pressed={view === "history"}
          className={cn(
            headerButton,
            view === "history" &&
              "bg-brand-100 text-brand-900 ring-1 ring-brand-200/80",
          )}
        >
          <History size={15} aria-hidden="true" />
          {t("header.history")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={startNew}
          className={headerButton}
        >
          <Plus size={15} aria-hidden="true" />
          {t("header.new")}
        </button>
        <button
          type="button"
          onClick={() => {
            assistant.cancelOpen();
            setOpen(false);
          }}
          aria-label={t("header.close")}
          title={t("header.close")}
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-xl text-ink-muted transition-colors hover:bg-brand-100/70 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          <X size={17} aria-hidden="true" />
        </button>
      </header>

      {errorText ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 border-b border-[#efcbc8] bg-[#fff7f6] px-4 py-2.5 text-xs font-medium text-[var(--red-700)]"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#fae8e7] text-[var(--red-700)] ring-1 ring-[#efcbc8]"
          >
            <AlertTriangle size={12} />
          </span>
          <p className="m-0 min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed">
            {errorText}
          </p>
          {notConfigured ? null : (
            <button
              type="button"
              onClick={assistant.clearError}
              aria-label={t("header.dismissError")}
              className="shrink-0 cursor-pointer rounded-lg p-1 text-[var(--red-700)] transition-colors hover:bg-[#fae8e7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--red-700)]"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      ) : null}

      {view === "history" ? (
        <AssistantHistoryList
          currentId={assistant.conversationId}
          onOpen={(id) => {
            setReviewPinnedId(null);
            void assistant.open(id);
          }}
          onDeleted={forgetDeleted}
        />
      ) : (
        <>
          {assistant.loading ? (
            <div className="flex flex-1 items-center justify-center bg-gradient-to-b from-brand-50/45 via-slate-50/40 to-white">
              <LoadingState label={t("loading")} />
            </div>
          ) : showEmpty ? (
            <div className="flex flex-1 flex-col items-center overflow-y-auto bg-gradient-to-b from-brand-50/50 via-slate-50/45 to-white px-6 py-6 text-center">
              <div className="dashboard-hero-surface my-auto w-full max-w-[360px] rounded-2xl border border-brand-100/90 p-5 shadow-[0_6px_22px_rgb(8_46_79_/_0.05)]">
                <DolphinMascot
                  size={64}
                  swim
                  mood="excited"
                  className="mx-auto"
                />
                <h3 className="m-0 mt-2 text-[15px] font-extrabold tracking-tight text-brand-950">
                  {t("empty.title")}
                </h3>
                <p className="m-0 mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {t("empty.description")}
                </p>
                {QUICK_START_GROUPS.map((group) => (
                  <div key={group.id}>
                    <p className="m-0 mb-2 mt-4 text-left text-[11px] font-bold uppercase tracking-wide text-ink-subtle">
                      {t(`empty.groups.${group.id}`)}
                    </p>
                    <ul className="m-0 flex list-none flex-col gap-2 p-0">
                      {group.chips.map((chip) => (
                        <li key={chip}>
                          <button
                            type="button"
                            disabled={busy || notConfigured}
                            onClick={() =>
                              composerRef.current?.fill(
                                t(`empty.chips.${chip}.prompt`),
                              )
                            }
                            className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl border border-brand-200/80 bg-white/95 px-3.5 py-2 text-left text-xs text-brand-950 shadow-2xs transition-all duration-150 hover:border-brand-300 hover:bg-brand-50/60 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <group.icon
                              size={14}
                              className="mt-0.5 shrink-0 text-brand-600"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold text-brand-900">
                                {t(`empty.chips.${chip}.label`)}
                              </span>
                              <span className="mt-0.5 line-clamp-2 block text-[11px] italic text-ink-muted">
                                {t(`empty.chips.${chip}.prompt`)}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <AssistantMessageList
              messages={assistant.messages}
              pending={assistant.pending}
              sending={assistant.sending}
              drafting={drafting}
              busy={busy}
              ratingIds={assistant.ratingIds}
              retryTarget={assistant.retryTarget}
              links={links}
              createdClassRemoved={assistant.createdClassRemoved}
              createdProgramRemoved={assistant.createdProgramRemoved}
              createdCourseRemoved={assistant.createdCourseRemoved}
              hideMentorChoices={mentorPickerOpen}
              hideReviewNoticeChoices={showReviewCard}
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
              footer={
                showReviewCard && assistant.latestPayload ? (
                  <AssistantReviewCard
                    payload={assistant.latestPayload}
                    conversationId={assistant.conversationId}
                    language={language}
                    busy={busy}
                    confirming={assistant.confirming}
                    onEdit={handleReviewEdit}
                    onConfirm={() => void confirmDraft()}
                    onMentorPickerChange={setMentorPickerOpen}
                  />
                ) : null
              }
            />
          )}
          <AssistantComposer
            ref={composerRef}
            busy={busy}
            locked={completed || notConfigured}
            lockedHint={completed ? t("composer.completedHint") : undefined}
            onStop={assistant.stoppable ? assistant.stop : undefined}
            onSend={(text) => {
              cardEditRef.current = false;
              setReviewPinnedId(null);
              return assistant.send(text);
            }}
          />
        </>
      )}
    </section>
  );
}
