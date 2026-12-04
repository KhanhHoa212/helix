import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { classAssistantApi } from "../api/classAssistantApi";
import { classAssistantKeys } from "../api/classAssistantKeys";
import type { AssistantLanguage } from "../types";

/**
 * Mentors matching a typed name, for the review card's picker. Free mentors can be picked; busy ones are listed
 * disabled with the reason, so the coordinator sees why they are out. `term` is what is typed, `queryTerm` the
 * debounced value that is sent: while they differ the list shows the loading state.
 */
export default function MentorSearchResults({
  conversationId,
  language,
  term,
  queryTerm,
  locked,
  currentId,
  onPick,
}: {
  conversationId: number;
  language: AssistantLanguage;
  term: string;
  queryTerm: string;
  locked: boolean;
  currentId: number | null;
  onPick(mentorId: number): void;
}) {
  const { t } = useTranslation("classAssistant");
  const settled = term === queryTerm;
  const options = useApiResource(
    (signal) =>
      classAssistantApi.getMentorOptions(
        conversationId,
        { search: queryTerm, language },
        { signal },
      ),
    [conversationId, queryTerm, language],
    {
      queryKey: classAssistantKeys.mentorOptions(
        conversationId,
        queryTerm,
        language,
      ),
      enabled: settled,
      refetchOnWindowFocus: false,
    },
  );

  if (!settled || options.loading)
    return (
      <p
        role="status"
        className="m-0 inline-flex items-center gap-2 text-xs font-medium text-ink-muted"
      >
        <DolphinSpinner size={14} className="text-brand-600" />
        {t("draft.mentorSearching")}
      </p>
    );
  if (options.error)
    return (
      <p role="alert" className="m-0 text-xs font-medium text-rose-700">
        {t("draft.mentorSearchError")}
      </p>
    );
  const items = options.data ?? [];
  if (!items.length)
    return (
      <p role="status" className="m-0 text-xs font-medium text-ink-muted">
        {t("draft.mentorSearchNone")}
      </p>
    );

  return (
    <ul data-mentor-list className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {items.map((mentor) => {
        const current = currentId === mentor.id;
        const hintId = `mentor-option-${mentor.id}-hint`;
        return (
          <li key={mentor.id}>
            <button
              type="button"
              disabled={locked || !mentor.available}
              aria-current={current ? "true" : undefined}
              aria-describedby={mentor.conflict ? hintId : undefined}
              onClick={() => onPick(mentor.id)}
              className={cn(
                "flex cursor-pointer flex-col rounded-xl border px-3 py-1.5 text-left text-xs font-semibold shadow-2xs transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-60",
                !mentor.available
                  ? "border-line bg-slate-50 text-ink-muted"
                  : current
                    ? "border-brand-400 bg-brand-50 text-brand-900"
                    : "border-brand-200/90 bg-white text-brand-800 hover:border-brand-300 hover:bg-brand-50",
              )}
            >
              <span>{mentor.fullName}</span>
              {mentor.conflict ? (
                <span
                  id={hintId}
                  className="mt-0.5 text-[11px] font-normal text-ink-muted"
                >
                  {mentor.conflict}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
