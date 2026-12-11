import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  FolderKanban,
  GraduationCap,
  SlidersHorizontal,
  UserCheck,
  Users,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import type { ClassAssistantPayload } from "../types";
import { groupSlots } from "../utils/draftFormat";

/**
 * Compact, scroll-free summary card rendered inline in the chat stream when a draft is ready
 * (or needs review), replacing the bulky nested-scroll review table. Clicking the inspect action
 * opens the full-height Draft Inspector without cramped double scrollbars.
 */
export default function InlineDraftSummaryCard({
  payload,
  busy,
  confirming,
  onInspect,
  onConfirm,
}: {
  payload: ClassAssistantPayload;
  busy: boolean;
  confirming: boolean;
  onInspect: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("classAssistant");
  const { draft, program, course } = payload;

  const isProgramOnly = payload.target === "Program" && !payload.isBundle;
  const isCourseOnly = payload.target === "Course" && !payload.isBundle;

  const Icon = isProgramOnly
    ? FolderKanban
    : isCourseOnly
      ? BookOpen
      : GraduationCap;

  const title = isProgramOnly
    ? (program?.name ?? t("draft.programTitle"))
    : isCourseOnly
      ? (course?.name ?? t("draft.courseTitle"))
      : (draft.name ?? t("review.sectionClass"));

  const subtitle = isProgramOnly
    ? program?.startDate && program?.endDate
      ? `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`
      : null
    : isCourseOnly
      ? [
          course?.programName ?? program?.name,
          course?.level ? t(`levels.${course.level}`) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : [
          program?.name ?? course?.programName ?? draft.programName,
          course?.name ?? draft.courseName,
        ]
          .filter(Boolean)
          .join(" › ");

  const groups = groupSlots(draft.slots);
  const scheduleSummary = groups
    .map((group) => {
      const days = group.days.map((d) => t(`days.short.${d}`)).join(", ");
      const time =
        group.start && group.end ? `${group.start}–${group.end}` : "";
      return time ? `${days} · ${time}` : days;
    })
    .join("; ");

  const hasBlocking = Boolean(payload.notices?.some((n) => n.blocking));
  const missingMentorOnly =
    !isProgramOnly &&
    !isCourseOnly &&
    payload.canConfirm &&
    !draft.mentorId &&
    !draft.mentorDeferred;

  const badgeTone = hasBlocking
    ? "danger"
    : missingMentorOnly
      ? "warning"
      : payload.canConfirm
        ? "success"
        : "info";

  const badgeLabel = hasBlocking
    ? t("draft.badgeNeedsFix")
    : missingMentorOnly
      ? t("draft.badgeNoMentor")
      : payload.canConfirm
        ? t("draft.badgeReady")
        : t("draft.badgeDrafting");

  const confirmLabel = isProgramOnly
    ? t("draft.createProgram")
    : isCourseOnly
      ? t("draft.createCourse")
      : payload.isBundle
        ? t("review.confirmBundle")
        : t("review.confirmClass");

  const locked = busy || confirming;

  return (
    <div className="assistant-msg-ai mt-3 w-full max-w-[60ch] overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-start justify-between gap-2.5 border-b border-line bg-surface-muted/45 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"
          >
            <Icon size={16} />
          </span>
          <div className="min-w-0">
            <p className="m-0 truncate text-sm font-semibold text-ink">
              {title}
            </p>
            {subtitle ? (
              <p className="m-0 mt-0.5 truncate text-xs text-ink-muted">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>
        <Badge tone={badgeTone} className="shrink-0">
          {badgeLabel}
        </Badge>
      </div>

      {!isProgramOnly && !isCourseOnly ? (
        <div className="space-y-1.5 px-3.5 py-2.5 text-xs text-ink">
          {draft.startDate && draft.endDate ? (
            <div className="flex items-center gap-2 text-ink-muted">
              <Calendar size={13} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate tabular-nums text-ink">
                {formatDate(draft.startDate)} – {formatDate(draft.endDate)}
                {scheduleSummary ? ` · ${scheduleSummary}` : ""}
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <UserCheck size={13} className="shrink-0" aria-hidden="true" />
              <span
                className={cn(
                  draft.mentorName ? "font-medium text-ink" : "text-ink-muted",
                )}
              >
                {draft.mentorName ?? t("draft.mentorDeferred")}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Users size={13} className="shrink-0" aria-hidden="true" />
              <span>
                {t("inlineDraft.capacity", { count: draft.capacity })}
              </span>
            </span>
            {draft.mentorId && draft.sessionsPreviewCount ? (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 tabular-nums">
                <CheckCircle2 size={12} aria-hidden="true" />
                {t("inlineDraft.sessionsCount", {
                  count: draft.sessionsPreviewCount,
                })}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {payload.notices && payload.notices.length > 0 ? (
        <div className="border-t border-line px-3.5 py-2">
          <p
            className={cn(
              "m-0 flex items-start gap-1.5 text-xs",
              hasBlocking ? "text-rose-600" : "text-amber-700",
            )}
          >
            <AlertTriangle
              size={13}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">
              {payload.notices[0].text}
            </span>
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/30 px-3.5 py-2.5">
        <button
          type="button"
          onClick={onInspect}
          disabled={locked}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-line-dark bg-surface px-3 text-xs font-semibold text-ink transition-all hover:border-brand-400 hover:bg-surface-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          {t("inlineDraft.inspectDetails")}
        </button>

        {payload.canConfirm ? (
          <Button
            type="button"
            variant="primary"
            size="sm"
            isLoading={confirming}
            disabled={locked}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
