import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Pencil,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import {
  DolphinMascot,
  DolphinSpinner,
} from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { PendingMessage } from "../hooks/useClassAssistant";
import type { ClassAssistantMessage, DraftChoice } from "../types";
import type { AssistantLinks } from "./draftCardParts";

const bubbleBase =
  "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed";
const userBubbleClass = cn(
  bubbleBase,
  "m-0 rounded-br-sm hero-blue text-white shadow-[0_4px_12px_rgb(13_121_199_/_0.22)]",
);
const createdLinkClass =
  "inline-flex items-center gap-1.5 rounded-xl border border-[#cbe8d7] bg-white px-3 py-1.5 text-xs font-bold text-brand-800 shadow-2xs transition-all duration-150 hover:border-brand-300 hover:bg-brand-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600";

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

function renderChoiceLabel(choice: DraftChoice) {
  if (choice.field === "course") {
    const sep = choice.label.lastIndexOf(" · ");
    if (sep > 0) {
      return (
        <>
          <span>{choice.label.slice(0, sep)}</span>
          <span className="font-medium text-brand-600/80">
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
  /** The review card shows the mentor picker itself. */
  hideMentor?: boolean;
  /** The review card shows duplicate/date quick actions directly on its notice cards. */
  hideReviewNotices?: boolean;
  onChoice: (choice: DraftChoice) => void;
}) {
  const { t } = useTranslation("classAssistant");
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
        className="mt-2 flex w-full max-w-full flex-wrap gap-1.5"
      >
        {choices.map((choice) => (
          <button
            key={`${choice.field}-${choice.value}`}
            type="button"
            disabled={disabled}
            onClick={() => onChoice(choice)}
            className={cn(
              "cursor-pointer rounded-full border px-3.5 py-1.5 text-left text-xs font-semibold shadow-2xs transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40",
              choice.field === "continue"
                ? "border-brand-300 bg-brand-50 text-brand-900 hover:border-brand-400 hover:bg-brand-100"
                : "border-dashed border-line-dark bg-white text-ink-muted hover:border-slate-300 hover:bg-slate-50 hover:text-ink",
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

  return (
    <div
      role="group"
      aria-label={t("messages.choices")}
      className="mt-2.5 w-full max-w-full space-y-2"
    >
      {primary.length > 0 ? (
        <div className="space-y-1">
          {groupKey ? (
            <p className="m-0 text-[11px] font-semibold text-ink-muted">
              {t(`messages.choicesGroup.${groupKey}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {primary.map((choice) => (
              <button
                key={`${choice.field}-${choice.value}`}
                type="button"
                disabled={disabled}
                onClick={() => onChoice(choice)}
                className="cursor-pointer rounded-xl border border-brand-200/90 bg-white px-3 py-1.5 text-left text-xs font-semibold text-brand-800 shadow-2xs transition-all duration-150 hover:border-brand-300 hover:bg-brand-50 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {renderChoiceLabel(choice)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {secondary.length > 0 ? (
        <div className="space-y-1">
          {primary.length > 0 ? (
            <p className="m-0 text-[11px] font-medium text-ink-subtle">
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
                className="cursor-pointer whitespace-nowrap rounded-full border border-dashed border-line-dark bg-white px-3 py-1 text-left text-xs font-medium text-ink-muted shadow-2xs transition-all duration-150 hover:border-brand-300 hover:bg-slate-50 hover:text-ink active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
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

function Feedback({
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
  const hasVote = message.feedback === 1 || message.feedback === -1;
  const prominent = latest || hasVote || saving;

  const button = (rating: 1 | -1, Icon: typeof ThumbsUp) => {
    const active = message.feedback === rating;
    const otherActive = hasVote && !active;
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
          "group/rate inline-flex h-6 min-w-[30px] cursor-pointer items-center justify-center rounded-full px-2.5 transition-all duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-40",
          active
            ? isHelpful
              ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 shadow-[0_1px_2px_rgb(16_185_129_/_0.12)] hover:bg-emerald-100/80 hover:text-emerald-800"
              : "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 shadow-[0_1px_2px_rgb(225_29_72_/_0.10)] hover:bg-rose-100/80 hover:text-rose-800"
            : cn(
                otherActive ? "text-slate-300" : "text-slate-400",
                isHelpful
                  ? "hover:bg-emerald-50/90 hover:text-emerald-700"
                  : "hover:bg-rose-50/90 hover:text-rose-700",
              ),
        )}
      >
        <Icon
          size={13}
          strokeWidth={active ? 2.2 : 1.85}
          aria-hidden="true"
          className={cn(
            "transition-transform duration-150",
            active
              ? isHelpful
                ? "fill-emerald-500/20 scale-[1.04]"
                : "fill-rose-500/20 scale-[1.04]"
              : isHelpful
                ? "group-hover/rate:-translate-y-px group-hover/rate:-rotate-6"
                : "group-hover/rate:translate-y-px group-hover/rate:rotate-6",
          )}
        />
      </button>
    );
  };

  return (
    <div
      className={cn(
        "mt-1.5 flex items-center gap-2 pl-9 transition-opacity duration-150",
        prominent
          ? "opacity-100"
          : "opacity-65 group-hover/assistant-msg:opacity-100 group-focus-within/assistant-msg:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-95",
      )}
    >
      <div
        role="group"
        aria-label={t("feedback.groupLabel")}
        className="inline-flex items-center rounded-full border border-slate-200/90 bg-white/95 p-0.5 shadow-[0_1px_2px_rgb(8_46_79_/_0.05)] transition-colors duration-150 hover:border-slate-300/90"
      >
        {button(1, ThumbsUp)}
        <span
          aria-hidden="true"
          className={cn(
            "mx-0.5 h-3 w-px shrink-0 rounded-full transition-opacity duration-150",
            hasVote ? "opacity-0" : "bg-slate-200/80",
          )}
        />
        {button(-1, ThumbsDown)}
      </div>
      {hasVote ? (
        <span
          className={cn(
            "select-none text-[11px] font-medium tracking-tight motion-safe:animate-in motion-safe:fade-in duration-150",
            message.feedback === 1 ? "text-emerald-700" : "text-rose-700",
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

export default function AssistantMessageList({
  messages,
  pending,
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
  footer,
}: {
  messages: ClassAssistantMessage[];
  pending: PendingMessage | null;
  sending: boolean;
  /** The conversation is still being drafted: only then do choice buttons make sense. */
  drafting: boolean;
  /** A turn or confirmation is running: buttons that change the conversation wait. */
  busy: boolean;
  /** Message ids whose rating update is currently in flight. */
  ratingIds?: ReadonlySet<number>;
  retryTarget: { message: ClassAssistantMessage; interrupted: boolean } | null;
  links: AssistantLinks;
  createdClassRemoved: boolean;
  createdProgramRemoved: boolean;
  createdCourseRemoved: boolean;
  /** The review card is choosing a mentor itself: do not draw the mentor buttons here as well. */
  hideMentorChoices?: boolean;
  /** The review card is open with its own notice actions: avoid repeating duplicate/date chips above it. */
  hideReviewNoticeChoices?: boolean;
  /** True while the newest messages come from a review-card edit: they are not scrolled to. */
  suppressReplyScroll?: RefObject<boolean>;
  onChoice: (choice: DraftChoice) => void;
  onRetry: (message: ClassAssistantMessage) => void;
  onRate: (message: ClassAssistantMessage, rating: 1 | -1) => void;
  /** The draft card, drawn after the last message. */
  footer?: ReactNode;
}) {
  const { t } = useTranslation("classAssistant");
  const logRef = useRef<HTMLDivElement>(null);
  // What the scroll rules last saw: null until the first run, then the ids of the first and last message.
  const seen = useRef<{ first: number | null; last: number | null } | null>(
    null,
  );
  // Only the newest message that carries a payload or a created item offers buttons: older ones describe an outdated step.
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

  // Scroll rules. Only the list itself moves (scrollTop), never the dock or the page, and always instantly.
  // - The user sends: jump to the end, where their bubble and the progress bubble are.
  useEffect(() => {
    const log = logRef.current;
    if (pending && log) log.scrollTop = log.scrollHeight;
  }, [pending]);
  // - A conversation is opened: jump to the end. A new reply arrives: show the top of the reply, because the review
  //   card below it is nearly as tall as the panel. The browser stops at the maximum, so a short reply ends at the end.
  // - A card edit (DraftEdit pill) or a vote leaves the list where it is.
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

  return (
    <div
      ref={logRef}
      className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain bg-gradient-to-b from-brand-50/40 via-slate-50/50 to-white px-4 py-4"
      role="log"
      aria-live="polite"
      aria-label={t("messages.log")}
    >
      {messages.map((message, index) => {
        if (message.kind === "DraftEdit")
          return (
            <div key={message.id} data-message-id={message.id}>
              <div className="flex justify-center">
                <p className="m-0 inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/90 px-3 py-1 text-center text-[11px] font-medium text-ink-muted shadow-2xs">
                  <Pencil
                    size={11}
                    className="text-brand-700"
                    aria-hidden="true"
                  />
                  {message.content}
                </p>
              </div>
              {drafting &&
              !busy &&
              message.id === choiceMessageId &&
              message.payload ? (
                <div className="flex flex-col items-start pl-9">
                  <ChoiceButtons
                    choices={message.payload.choices}
                    disabled={busy}
                    hideMentor={hideMentorChoices}
                    onChoice={onChoice}
                  />
                </div>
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
            <div key={message.id} data-message-id={message.id}>
              <div className="rounded-2xl border border-[#cbe8d7] bg-[#f2fbf6] p-3.5 text-sm text-[var(--green-700)] shadow-[0_4px_14px_rgb(35_122_71_/_0.07)]">
                <p className="m-0 flex items-start gap-2 font-semibold">
                  <CheckCircle2
                    size={18}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 break-words">{message.content}</span>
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
                    <span className="text-xs font-medium text-[var(--green-700)]">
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
                <div className="flex flex-col items-start pl-9">
                  <ChoiceButtons
                    choices={item.choices}
                    disabled={busy}
                    hideMentor={hideMentorChoices}
                    onChoice={onChoice}
                  />
                </div>
              ) : null}
            </div>
          );
        }
        if (message.kind === "ClassCreated")
          return (
            <div
              key={message.id}
              data-message-id={message.id}
              className="rounded-2xl border border-[#cbe8d7] bg-[#f2fbf6] p-3.5 text-sm text-[var(--green-700)] shadow-[0_4px_14px_rgb(35_122_71_/_0.07)]"
            >
              <p className="m-0 flex items-start gap-2 font-semibold">
                <CheckCircle2
                  size={18}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">{message.content}</span>
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
                {message.classCreated?.createdProgramId ? (
                  !createdProgramRemoved ? (
                    <Link
                      to={links.program(message.classCreated.createdProgramId)}
                      className={createdLinkClass}
                    >
                      {t("messages.openProgram")}
                      <ExternalLink size={13} aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="text-xs font-medium text-[var(--green-700)]">
                      {t("messages.programRemoved")}
                    </span>
                  )
                ) : null}
                {message.classCreated?.createdCourseId ? (
                  !createdCourseRemoved ? (
                    <Link
                      to={links.course(message.classCreated.createdCourseId)}
                      className={createdLinkClass}
                    >
                      {t("messages.openCourse")}
                      <ExternalLink size={13} aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="text-xs font-medium text-[var(--green-700)]">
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
                  <span className="text-xs font-medium text-[var(--green-700)]">
                    {t("messages.classRemoved")}
                  </span>
                )}
              </div>
            </div>
          );
        if (message.role === "User")
          return (
            <div
              key={message.id}
              data-message-id={message.id}
              className="flex flex-col items-end"
            >
              <p className={userBubbleClass}>{message.content}</p>
              {retryTarget?.message.id === message.id &&
              retryTarget.interrupted ? (
                <p className="m-0 mt-1 max-w-[85%] text-xs text-ink-muted">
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
        return (
          <div
            key={message.id}
            data-message-id={message.id}
            className="group/assistant-msg flex flex-col items-start"
          >
            <div className="flex max-w-full items-start gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl border bg-white shadow-2xs",
                  isError ? "border-[#efcbc8]" : "border-brand-200/80",
                )}
              >
                <DolphinMascot size={18} mood={isError ? "worried" : "happy"} />
              </span>
              {isError ? (
                <div
                  className={cn(
                    bubbleBase,
                    "rounded-tl-sm border border-[#efc7c5] bg-[#fff7f6] text-[var(--red-700)] shadow-[0_2px_10px_rgb(185_54_50_/_0.07)]",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#fae8e7] text-[var(--red-700)] ring-1 ring-[#efc7c5]"
                    >
                      <AlertTriangle size={12} />
                    </span>
                    <p className="m-0 min-w-0 flex-1 leading-relaxed">
                      {message.content}
                    </p>
                  </div>
                  {showRetry && retryTarget ? (
                    <div className="mt-2.5 border-t border-[#f3d4d2] pt-2">
                      <button
                        type="button"
                        onClick={() => onRetry(retryTarget.message)}
                        disabled={busy}
                        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-[#e7b5b2] bg-white px-2.5 text-xs font-semibold text-[var(--red-700)] shadow-2xs transition-colors hover:bg-[#fae8e7]/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        {t("messages.retry")}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p
                  className={cn(
                    bubbleBase,
                    "m-0 rounded-tl-sm border border-slate-200/90 bg-white text-ink shadow-[0_2px_10px_rgb(8_46_79_/_0.05)]",
                  )}
                >
                  {message.content}
                </p>
              )}
            </div>
            {message.kind === "Text" ? (
              <Feedback
                message={message}
                disabled={busy}
                saving={ratingIds.has(message.id)}
                latest={message.id === latestFeedbackMessageId}
                onRate={onRate}
              />
            ) : null}
            {drafting &&
            !busy &&
            message.id === choiceMessageId &&
            message.payload ? (
              <div className="pl-9">
                <ChoiceButtons
                  choices={message.payload.choices}
                  disabled={busy}
                  hideMentor={hideMentorChoices}
                  hideReviewNotices={hideReviewNoticeChoices}
                  onChoice={onChoice}
                />
              </div>
            ) : null}
          </div>
        );
      })}
      {retryTarget?.interrupted && !sending ? (
        <button
          type="button"
          onClick={() => onRetry(retryTarget.message)}
          disabled={busy}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink shadow-2xs transition-colors hover:border-brand-300 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw size={13} aria-hidden="true" />
          {t("messages.retry")}
        </button>
      ) : null}
      {pending ? (
        <div className="flex flex-col items-end">
          <p className={userBubbleClass}>{pending.text}</p>
        </div>
      ) : null}
      {sending ? (
        <div
          className="inline-flex items-center gap-2 rounded-full border border-brand-200/70 bg-white px-3 py-1.5 text-xs font-medium text-brand-900 shadow-[0_2px_8px_rgb(8_46_79_/_0.06)]"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <DolphinSpinner size={15} className="text-brand-600" />
          {/* role="status" is a polite live region; the fixed sentence is announced once when the turn starts. */}
          <span>{t("messages.processing")}</span>
        </div>
      ) : null}
      {footer}
    </div>
  );
}
