import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  LoaderCircle,
  RotateCw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type {
  AssistantProgressEntry,
  PendingMessage,
} from "../hooks/useClassAssistant";
import type { ClassAssistantMessage, DraftChoice } from "../types";
import type { AssistantLinks } from "./draftCardParts";

const createdLinkClass =
  "inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand-400 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600";

const SECONDARY_CHOICE_FIELDS = new Set<DraftChoice["field"]>([
  "browsePrograms",
  "newCourse",
  "newProgram",
  "backToStep",
  "mentorLater",
]);

function primaryGroupKey(
  field: DraftChoice["field"] | undefined,
):
  | "course"
  | "program"
  | "slot"
  | "applyDates"
  | "mentor"
  | "level"
  | "useExisting"
  | null {
  switch (field) {
    case "course":
    case "program":
    case "slot":
    case "applyDates":
    case "mentor":
    case "level":
    case "useExisting":
      return field;
    default:
      return null;
  }
}

/** Lightweight, zero-dependency inline bold & code formatter for assistant replies. */
function renderInline(text: string): ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={index}
          className="rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-[0.85em] text-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/** Formats paragraphs, bullet lists, and numbered lists cleanly without raw markdown characters. */
function FormattedReply({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Bullet list block (- , * , • )
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className="m-0 list-disc space-y-1 pl-4 text-sm leading-6 text-ink"
        >
          {items.map((item, idx) => (
            <li key={idx} className="pl-0.5 [overflow-wrap:anywhere]">
              {renderInline(item)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Numbered list block (1. , 2. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="m-0 list-decimal space-y-1 pl-5 text-sm leading-6 text-ink"
        >
          {items.map((item, idx) => (
            <li key={idx} className="pl-0.5 [overflow-wrap:anywhere]">
              {renderInline(item)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Regular paragraph (preserve single line breaks inside the same paragraph)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p
        key={`p-${i}`}
        className="m-0 whitespace-pre-wrap text-sm leading-6 text-ink text-pretty [overflow-wrap:anywhere]"
      >
        {renderInline(paraLines.join("\n"))}
      </p>,
    );
  }

  return <div className="max-w-[60ch] space-y-2">{blocks}</div>;
}

type ProgressKey =
  | "progress.thinking"
  | "progress.saving"
  | "progress.tools.get_school_catalog"
  | "progress.tools.query_school_data"
  | "progress.tools.update_existing_record"
  | "progress.tools.check_mentor_availability"
  | "progress.tools.select_existing_program_or_course"
  | "progress.tools.configure_new_program_draft"
  | "progress.tools.configure_new_course_draft"
  | "progress.tools.configure_class_draft"
  | "progress.tools.manage_conversation_flow"
  | "progress.tools.get_class_details"
  | "progress.tools.get_mentor_schedule"
  | "progress.tools.default";

function progressKeyFor(entry: AssistantProgressEntry): ProgressKey {
  if (entry.step === "Thinking") return "progress.thinking";
  if (entry.step === "Saving") return "progress.saving";
  switch (entry.tool) {
    case "get_school_catalog":
      return "progress.tools.get_school_catalog";
    case "query_school_data":
      return "progress.tools.query_school_data";
    case "update_existing_record":
      return "progress.tools.update_existing_record";
    case "check_mentor_availability":
      return "progress.tools.check_mentor_availability";
    case "select_existing_program_or_course":
      return "progress.tools.select_existing_program_or_course";
    case "configure_new_program_draft":
      return "progress.tools.configure_new_program_draft";
    case "configure_new_course_draft":
      return "progress.tools.configure_new_course_draft";
    case "configure_class_draft":
      return "progress.tools.configure_class_draft";
    case "manage_conversation_flow":
      return "progress.tools.manage_conversation_flow";
    case "get_class_details":
      return "progress.tools.get_class_details";
    case "get_mentor_schedule":
      return "progress.tools.get_mentor_schedule";
    default:
      return "progress.tools.default";
  }
}

/** Collapsible tool-step trace following Evon chat.md (grid-rows 0fr <-> 1fr, single spinner). */
function ToolProgressTrace({
  steps,
  running,
}: {
  steps: AssistantProgressEntry[];
  running: boolean;
}) {
  const { t } = useTranslation("classAssistant");
  const [expanded, setExpanded] = useState(false);

  if (!running && steps.length === 0) return null;

  const activeStep =
    [...steps].reverse().find((s) => !s.done) ?? steps[steps.length - 1];
  const hasStepList = steps.length > 0;

  const summaryText = running
    ? expanded && hasStepList
      ? t("progress.runningCount", { count: steps.length })
      : activeStep
        ? t(progressKeyFor(activeStep))
        : t("messages.processing")
    : t("progress.doneCount", { count: steps.length });

  return (
    <div
      className="mb-1.5"
      role={running ? "status" : undefined}
      aria-live={running ? "polite" : undefined}
    >
      <button
        type="button"
        disabled={!hasStepList}
        aria-expanded={hasStepList ? expanded : undefined}
        onClick={() => hasStepList && setExpanded((prev) => !prev)}
        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md text-xs font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-default"
      >
        {hasStepList ? (
          <ChevronRight
            size={14}
            aria-hidden="true"
            className={cn(
              "shrink-0 transition-transform duration-150",
              expanded && "rotate-90",
            )}
          />
        ) : (
          <LoaderCircle
            size={14}
            aria-hidden="true"
            className="shrink-0 animate-spin text-brand-600"
          />
        )}
        <span>{summaryText}</span>
        {running && !expanded ? (
          <span
            aria-hidden="true"
            className="ml-0.5 inline-flex items-center gap-0.5"
          >
            <span className="assistant-typing-dot size-1 rounded-full bg-brand-600" />
            <span className="assistant-typing-dot size-1 rounded-full bg-brand-600" />
            <span className="assistant-typing-dot size-1 rounded-full bg-brand-600" />
          </span>
        ) : null}
      </button>

      {hasStepList ? (
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-200 ease-out",
            expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
          aria-hidden={!expanded}
          inert={!expanded}
        >
          <div className="overflow-hidden">
            <ul className="m-0 ml-[6px] mt-1.5 list-none space-y-2 border-l border-line pl-4">
              {steps.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center gap-2 text-xs text-ink-muted"
                >
                  {entry.done || !running ? (
                    <Check
                      size={13}
                      aria-hidden="true"
                      className="shrink-0 text-ink-subtle"
                    />
                  ) : (
                    <LoaderCircle
                      size={13}
                      aria-hidden="true"
                      className="shrink-0 animate-spin text-brand-600"
                    />
                  )}
                  <span className="min-w-0 truncate text-ink">
                    {t(progressKeyFor(entry))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function renderChoiceLabel(choice: DraftChoice) {
  if (choice.field === "course") {
    const sep = choice.label.lastIndexOf(" · ");
    if (sep > 0) {
      return (
        <>
          <span>{choice.label.slice(0, sep)}</span>
          <span className="font-normal text-ink-muted">
            {choice.label.slice(sep)}
          </span>
        </>
      );
    }
  }
  return choice.label;
}

function ChoiceButtons({
  choices: allChoices,
  disabled,
  hideMentor = false,
  hideReviewNotices = false,
  onChoice,
}: {
  choices: DraftChoice[];
  disabled: boolean;
  hideMentor?: boolean;
  hideReviewNotices?: boolean;
  onChoice: (choice: DraftChoice) => void;
}) {
  const { t } = useTranslation("classAssistant");
  const [showAllPrimary, setShowAllPrimary] = useState(false);
  const choices = allChoices.filter((choice) => {
    if (
      hideMentor &&
      (choice.field === "mentor" || choice.field === "mentorLater")
    )
      return false;
    if (
      hideReviewNotices &&
      (choice.field === "useExisting" || choice.field === "applyDates")
    )
      return false;
    return true;
  });
  if (!choices.length) return null;

  const isContinuePrompt = choices.some(
    (choice) => choice.field === "continue" || choice.field === "finish",
  );
  if (isContinuePrompt) {
    return (
      <div
        role="group"
        aria-label={t("messages.choices")}
        className="mt-2.5 flex w-full max-w-full flex-wrap gap-2"
      >
        {choices.map((choice) => (
          <button
            key={`${choice.field}-${choice.value}`}
            type="button"
            disabled={disabled}
            onClick={() => onChoice(choice)}
            className={cn(
              "cursor-pointer rounded-xl border px-3 py-1.5 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40",
              choice.field === "continue"
                ? "border-brand-600 bg-brand-600 text-white hover:bg-brand-700"
                : "border-line-dark bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink",
            )}
          >
            {choice.label}
          </button>
        ))}
      </div>
    );
  }

  const primary = choices.filter(
    (choice) => !SECONDARY_CHOICE_FIELDS.has(choice.field),
  );
  const secondary = choices.filter((choice) =>
    SECONDARY_CHOICE_FIELDS.has(choice.field),
  );
  const groupKey = primaryGroupKey(primary[0]?.field);
  const VISIBLE_LIMIT = 5;
  const hiddenCount = Math.max(0, primary.length - VISIBLE_LIMIT);
  const visiblePrimary = showAllPrimary
    ? primary
    : primary.slice(0, VISIBLE_LIMIT);

  return (
    <div
      role="group"
      aria-label={t("messages.choices")}
      className="mt-3 w-full max-w-full space-y-2.5"
    >
      {primary.length > 0 ? (
        <div className="space-y-1.5">
          {groupKey ? (
            <p className="m-0 text-xs font-medium text-ink-muted">
              {t(`messages.choicesGroup.${groupKey}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {visiblePrimary.map((choice, idx) => (
              <button
                key={`${choice.field}-${choice.value}`}
                type="button"
                disabled={disabled}
                onClick={() => onChoice(choice)}
                style={{ animationDelay: `${Math.min(idx * 30, 150)}ms` }}
                className="assistant-chip-in cursor-pointer rounded-xl border border-line-dark bg-surface px-3 py-1.5 text-left text-xs font-medium text-ink transition-all hover:border-brand-400 hover:bg-surface-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {renderChoiceLabel(choice)}
              </button>
            ))}
            {hiddenCount > 0 ? (
              <button
                type="button"
                onClick={() => setShowAllPrimary((prev) => !prev)}
                className="cursor-pointer rounded-xl border border-transparent bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                {showAllPrimary
                  ? t("messages.showLessChoices")
                  : t("messages.showMoreChoices", { count: hiddenCount })}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {secondary.length > 0 ? (
        <div className="space-y-1.5">
          {primary.length > 0 ? (
            <p className="m-0 text-xs text-ink-subtle">
              {t("messages.choicesGroup.actions")}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {secondary.map((choice) => (
              <button
                key={`${choice.field}-${choice.value}`}
                type="button"
                disabled={disabled}
                onClick={() => onChoice(choice)}
                className="cursor-pointer whitespace-nowrap rounded-xl border border-dashed border-line-dark bg-surface px-3 py-1.5 text-left text-xs font-medium text-ink-muted transition-colors hover:border-brand-400 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {choice.field === "newCourse" || choice.field === "newProgram"
                  ? `+ ${choice.label}`
                  : choice.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Compact ghost action bar directly under assistant responses (Copy + Helpful/Not Helpful). */
function MessageActions({
  message,
  disabled,
  saving = false,
  latest = false,
  onRate,
}: {
  message: ClassAssistantMessage;
  disabled: boolean;
  saving?: boolean;
  latest?: boolean;
  onRate: (message: ClassAssistantMessage, rating: 1 | -1) => void;
}) {
  const { t } = useTranslation("classAssistant");
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const hasVote = message.feedback === 1 || message.feedback === -1;
  const prominent = latest || hasVote || saving || copied;

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denials in non-secure environments.
    }
  };

  const rateBtn = (rating: 1 | -1, Icon: typeof ThumbsUp) => {
    const active = message.feedback === rating;
    const isHelpful = rating === 1;
    const ariaLabel = isHelpful
      ? t("feedback.helpful")
      : t("feedback.notHelpful");
    const tooltip = active
      ? isHelpful
        ? t("feedback.clearHelpful")
        : t("feedback.clearNotHelpful")
      : ariaLabel;

    return (
      <button
        type="button"
        aria-pressed={active}
        aria-busy={saving || undefined}
        aria-label={ariaLabel}
        title={tooltip}
        disabled={disabled}
        onClick={() => {
          if (disabled || saving) return;
          onRate(message, rating);
        }}
        className={cn(
          "grid size-7 cursor-pointer place-items-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40",
          active
            ? isHelpful
              ? "bg-emerald-500/15 text-emerald-700"
              : "bg-rose-500/15 text-rose-600"
            : "text-ink-subtle hover:bg-surface-hover hover:text-ink",
        )}
      >
        <Icon size={14} strokeWidth={active ? 2.2 : 1.85} aria-hidden="true" />
      </button>
    );
  };

  return (
    /* -ml-1.5 aligns the first ghost icon cleanly with the left edge of the reply prose (chat.md N11) */
    <div
      className={cn(
        "-ml-1.5 mt-1 flex items-center gap-0.5 transition-opacity duration-150",
        prominent
          ? "opacity-100"
          : "opacity-0 group-hover/assistant-msg:opacity-100 group-focus-within/assistant-msg:opacity-100 [@media(hover:none)]:opacity-100",
      )}
    >
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={copied ? t("messages.copied") : t("messages.copy")}
        title={copied ? t("messages.copied") : t("messages.copy")}
        className="grid size-7 cursor-pointer place-items-center rounded-lg text-ink-subtle transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
      >
        {copied ? (
          <Check size={14} className="text-emerald-600" aria-hidden="true" />
        ) : (
          <Copy size={14} aria-hidden="true" />
        )}
      </button>
      <div
        role="group"
        aria-label={t("feedback.groupLabel")}
        className="inline-flex items-center gap-0.5"
      >
        {rateBtn(1, ThumbsUp)}
        {rateBtn(-1, ThumbsDown)}
      </div>
      {hasVote ? (
        <span
          className={cn(
            "ml-1 select-none text-[11px] font-medium",
            message.feedback === 1 ? "text-emerald-700" : "text-rose-600",
          )}
        >
          {message.feedback === 1
            ? t("feedback.ratedHelpful")
            : t("feedback.ratedNotHelpful")}
        </span>
      ) : null}
    </div>
  );
}

const EMPTY_RATING_IDS: ReadonlySet<number> = new Set();
const EMPTY_STEPS: AssistantProgressEntry[] = [];
const EMPTY_STEPS_MAP: Record<number, AssistantProgressEntry[]> = {};

export default function AssistantMessageList({
  messages,
  pending,
  liveSteps = EMPTY_STEPS,
  stepsByMessageId = EMPTY_STEPS_MAP,
  sending,
  drafting,
  busy,
  ratingIds = EMPTY_RATING_IDS,
  retryTarget,
  links,
  createdClassRemoved,
  createdProgramRemoved,
  createdCourseRemoved,
  hideMentorChoices = false,
  hideReviewNoticeChoices = false,
  suppressReplyScroll,
  onChoice,
  onRetry,
  onRate,
  onPostCreateAction,
  footer,
}: {
  messages: ClassAssistantMessage[];
  pending: PendingMessage | null;
  liveSteps?: AssistantProgressEntry[];
  stepsByMessageId?: Record<number, AssistantProgressEntry[]>;
  sending: boolean;
  drafting: boolean;
  busy: boolean;
  ratingIds?: ReadonlySet<number>;
  retryTarget: { message: ClassAssistantMessage; interrupted: boolean } | null;
  links: AssistantLinks;
  createdClassRemoved: boolean;
  createdProgramRemoved: boolean;
  createdCourseRemoved: boolean;
  hideMentorChoices?: boolean;
  hideReviewNoticeChoices?: boolean;
  suppressReplyScroll?: RefObject<boolean>;
  onChoice: (choice: DraftChoice) => void;
  onRetry: (message: ClassAssistantMessage) => void;
  onRate: (message: ClassAssistantMessage, rating: 1 | -1) => void;
  onPostCreateAction?: (prompt: string, direct?: boolean) => void;
  footer?: ReactNode;
}) {
  const { t } = useTranslation("classAssistant");
  const logRef = useRef<HTMLDivElement>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const seen = useRef<{ first: number | null; last: number | null } | null>(
    null,
  );

  let choiceMessageId: number | null = null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].payload || messages[index].createdItem) {
      choiceMessageId = messages[index].id;
      break;
    }
  }
  let latestFeedbackMessageId: number | null = null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (
      messages[index].role === "Assistant" &&
      messages[index].kind === "Text"
    ) {
      latestFeedbackMessageId = messages[index].id;
      break;
    }
  }
  const lastIndex = messages.length - 1;

  useEffect(() => {
    const log = logRef.current;
    if (pending && log) log.scrollTop = log.scrollHeight;
  }, [pending, liveSteps.length]);

  const firstId = messages[0]?.id ?? null;
  const lastId = messages[lastIndex]?.id ?? null;
  useEffect(() => {
    const log = logRef.current;
    const previous = seen.current;
    seen.current = { first: firstId, last: lastId };
    if (!log) return;
    if (
      previous === null ||
      (previous.first !== null && previous.first !== firstId)
    ) {
      if (lastId !== null) log.scrollTop = log.scrollHeight;
      return;
    }
    if (previous.last === lastId || suppressReplyScroll?.current) return;
    const added =
      previous.last === null
        ? messages
        : messages.slice(
            messages.findIndex((item) => item.id === previous.last) + 1,
          );
    const reply = [...added].reverse().find((item) => item.role !== "User");
    if (!reply) return;
    const element = log.querySelector<HTMLElement>(
      `[data-message-id="${reply.id}"]`,
    );
    if (!element) return;
    log.scrollTop =
      element.getBoundingClientRect().top -
      log.getBoundingClientRect().top +
      log.scrollTop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstId, lastId]);

  const handleScroll = () => {
    const log = logRef.current;
    if (!log) return;
    const distance = log.scrollHeight - log.scrollTop - log.clientHeight;
    setScrolledUp(distance > 120);
  };

  const scrollToBottom = () => {
    const log = logRef.current;
    if (!log) return;
    log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-surface">
      <div
        ref={logRef}
        onScroll={handleScroll}
        className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4"
        role="log"
        aria-live="polite"
        aria-label={t("messages.log")}
      >
        {messages.map((message, index) => {
          if (message.kind === "DraftEdit")
            return (
              <div key={message.id} data-message-id={message.id}>
                <div className="flex items-center gap-2.5 py-0.5">
                  <span className="h-px flex-1 bg-line" aria-hidden="true" />
                  <span className="text-[11px] font-medium text-ink-subtle">
                    {message.content}
                  </span>
                  <span className="h-px flex-1 bg-line" aria-hidden="true" />
                </div>
                {drafting &&
                !busy &&
                message.id === choiceMessageId &&
                message.payload ? (
                  <ChoiceButtons
                    choices={message.payload.choices}
                    disabled={busy}
                    hideMentor={hideMentorChoices}
                    onChoice={onChoice}
                  />
                ) : null}
              </div>
            );

          if (
            (message.kind === "ProgramCreated" ||
              message.kind === "CourseCreated") &&
            message.createdItem
          ) {
            const item = message.createdItem;
            const isProgram = message.kind === "ProgramCreated";
            const removed = isProgram
              ? createdProgramRemoved
              : createdCourseRemoved;
            return (
              <div
                key={message.id}
                data-message-id={message.id}
                className="assistant-success-pop"
              >
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-3.5 text-sm text-ink">
                  <p className="m-0 flex items-start gap-2 font-semibold text-emerald-700">
                    <CheckCircle2
                      size={17}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">
                      {message.content}
                    </span>
                  </p>
                  <div className="mt-2.5 pl-6">
                    {item.id && !removed ? (
                      <Link
                        to={
                          isProgram
                            ? links.program(item.id)
                            : links.course(item.id)
                        }
                        className={createdLinkClass}
                      >
                        {t(
                          isProgram
                            ? "messages.openProgram"
                            : "messages.openCourse",
                        )}
                        <ExternalLink size={13} aria-hidden="true" />
                      </Link>
                    ) : (
                      <span className="text-xs font-medium text-ink-muted">
                        {t(
                          isProgram
                            ? "messages.programRemoved"
                            : "messages.courseRemoved",
                        )}
                      </span>
                    )}
                  </div>
                </div>
                {drafting && !busy && message.id === choiceMessageId ? (
                  <ChoiceButtons
                    choices={item.choices}
                    disabled={busy}
                    hideMentor={hideMentorChoices}
                    onChoice={onChoice}
                  />
                ) : null}
              </div>
            );
          }

          if (message.kind === "ClassCreated") {
            const showFollowUps =
              index === lastIndex && !busy && Boolean(onPostCreateAction);
            const mentorDeferred = Boolean(
              message.classCreated?.mentorDeferred,
            );
            return (
              <div
                key={message.id}
                data-message-id={message.id}
                className="assistant-success-pop space-y-2.5"
              >
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-3.5 text-sm text-ink">
                  <p className="m-0 flex items-start gap-2 font-semibold text-emerald-700">
                    <CheckCircle2
                      size={17}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">
                      {message.content}
                    </span>
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
                    {message.classCreated?.createdProgramId ? (
                      !createdProgramRemoved ? (
                        <Link
                          to={links.program(
                            message.classCreated.createdProgramId,
                          )}
                          className={createdLinkClass}
                        >
                          {t("messages.openProgram")}
                          <ExternalLink size={13} aria-hidden="true" />
                        </Link>
                      ) : (
                        <span className="text-xs font-medium text-ink-muted">
                          {t("messages.programRemoved")}
                        </span>
                      )
                    ) : null}
                    {message.classCreated?.createdCourseId ? (
                      !createdCourseRemoved ? (
                        <Link
                          to={links.course(
                            message.classCreated.createdCourseId,
                          )}
                          className={createdLinkClass}
                        >
                          {t("messages.openCourse")}
                          <ExternalLink size={13} aria-hidden="true" />
                        </Link>
                      ) : (
                        <span className="text-xs font-medium text-ink-muted">
                          {t("messages.courseRemoved")}
                        </span>
                      )
                    ) : null}
                    {message.classCreated?.classId && !createdClassRemoved ? (
                      <Link
                        to={links.class(message.classCreated.classId)}
                        className={createdLinkClass}
                      >
                        {t("messages.openClass")}
                        <ExternalLink size={13} aria-hidden="true" />
                      </Link>
                    ) : (
                      <span className="text-xs font-medium text-ink-muted">
                        {t("messages.classRemoved")}
                      </span>
                    )}
                  </div>
                </div>
                {showFollowUps && onPostCreateAction ? (
                  <div className="space-y-1.5">
                    <p className="m-0 text-xs font-medium text-ink-muted">
                      {t("postCreate.label")}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {mentorDeferred ? (
                        <button
                          type="button"
                          onClick={() =>
                            onPostCreateAction(
                              t("postCreate.assignMentorPrompt"),
                              true,
                            )
                          }
                          className="assistant-chip-in cursor-pointer rounded-xl border border-brand-400 bg-brand-50/60 px-3 py-1.5 text-xs font-semibold text-brand-700 transition-all hover:bg-brand-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                        >
                          {t("postCreate.assignMentor")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          onPostCreateAction(
                            t("postCreate.editNameCapacityPrompt"),
                            false,
                          )
                        }
                        className="assistant-chip-in cursor-pointer rounded-xl border border-line-dark bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-all hover:border-brand-400 hover:bg-surface-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                      >
                        {t("postCreate.editNameCapacity")}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onPostCreateAction(
                            t("postCreate.editSchedulePrompt"),
                            false,
                          )
                        }
                        className="assistant-chip-in cursor-pointer rounded-xl border border-line-dark bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-all hover:border-brand-400 hover:bg-surface-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                      >
                        {t("postCreate.editSchedule")}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onPostCreateAction(
                            t("postCreate.createAnotherPrompt"),
                            false,
                          )
                        }
                        className="assistant-chip-in cursor-pointer rounded-xl border border-dashed border-line-dark bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-all hover:border-brand-400 hover:bg-surface-hover hover:text-ink active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                      >
                        {t("postCreate.createAnother")}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          }

          if (message.role === "User")
            return (
              <div
                key={message.id}
                data-message-id={message.id}
                className="assistant-msg-user flex flex-col items-end"
              >
                <p className="m-0 w-fit max-w-[84%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-line/80 bg-surface-muted px-3.5 py-2.5 text-sm leading-6 text-ink [overflow-wrap:anywhere]">
                  {message.content}
                </p>
                {retryTarget?.message.id === message.id &&
                retryTarget.interrupted ? (
                  <p className="m-0 mt-1 max-w-[84%] text-xs text-ink-muted">
                    {t("messages.interrupted")}
                  </p>
                ) : null}
              </div>
            );

          const isError = message.kind === "Error";
          const showRetry =
            isError &&
            index === lastIndex &&
            retryTarget !== null &&
            !retryTarget.interrupted;
          const recordedSteps = stepsByMessageId[message.id] ?? EMPTY_STEPS;

          return (
            <div
              key={message.id}
              data-message-id={message.id}
              className="assistant-msg-ai group/assistant-msg flex flex-col items-start"
            >
              {isError ? (
                <div className="w-full max-w-[60ch] rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-3 text-sm">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      size={15}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-rose-600"
                    />
                    <p className="m-0 min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed text-ink">
                      {message.content}
                    </p>
                  </div>
                  {showRetry && retryTarget ? (
                    <div className="mt-2.5 pl-6">
                      <button
                        type="button"
                        onClick={() => onRetry(retryTarget.message)}
                        disabled={busy}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line-dark bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <RotateCw size={12} aria-hidden="true" />
                        {t("messages.retry")}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <>
                  {recordedSteps.length > 0 ? (
                    <ToolProgressTrace steps={recordedSteps} running={false} />
                  ) : null}
                  <FormattedReply content={message.content} />
                  {message.kind === "Text" ? (
                    <MessageActions
                      message={message}
                      disabled={busy}
                      saving={ratingIds.has(message.id)}
                      latest={message.id === latestFeedbackMessageId}
                      onRate={onRate}
                    />
                  ) : null}
                </>
              )}

              {drafting &&
              !busy &&
              message.id === choiceMessageId &&
              message.payload ? (
                <ChoiceButtons
                  choices={message.payload.choices}
                  disabled={busy}
                  hideMentor={hideMentorChoices}
                  hideReviewNotices={hideReviewNoticeChoices}
                  onChoice={onChoice}
                />
              ) : null}
            </div>
          );
        })}

        {retryTarget?.interrupted && !sending ? (
          <button
            type="button"
            onClick={() => onRetry(retryTarget.message)}
            disabled={busy}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-line-dark bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCw size={13} aria-hidden="true" />
            {t("messages.retry")}
          </button>
        ) : null}

        {pending ? (
          <div className="assistant-msg-user flex flex-col items-end">
            <p className="m-0 w-fit max-w-[84%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-line/80 bg-surface-muted px-3.5 py-2.5 text-sm leading-6 text-ink [overflow-wrap:anywhere]">
              {pending.text}
            </p>
          </div>
        ) : null}

        {sending ? (
          <div className="assistant-msg-ai flex flex-col items-start">
            <ToolProgressTrace steps={liveSteps} running />
          </div>
        ) : null}

        {footer}
      </div>

      {scrolledUp ? (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label={t("messages.scrollToBottom")}
          title={t("messages.scrollToBottom")}
          className="absolute bottom-3 left-1/2 z-10 grid size-8 -translate-x-1/2 cursor-pointer place-items-center rounded-full border border-line bg-surface text-ink-muted shadow-md transition-all hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          <ArrowDown size={15} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
