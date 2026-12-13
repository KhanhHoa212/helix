import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient, type MutationState } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { ErrorState } from "@/components/common/AsyncStates";
import { useTranslation } from "@/shared/i18n";
import {
  useStartSelfStudy,
  startMutationKey,
} from "../hooks/useStartSelfStudy";
import type {
  SelfStudySession,
  SelfStudySkill,
  StartSelfStudyInput,
} from "../types";
import { PRACTICE_CARD, SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

/** A start older than this is not the one this screen was opened for (the address was reloaded or shared). */
const FRESH_MS = 20_000;

/**
 * The state of the latest start, read straight from the mutation cache each time it changes. `useMutationState` only
 * learns of changes after it has subscribed, so a start that the server answered between this screen's first render and
 * its subscription was never seen and the screen waited for ever.
 */
function useLatestStart():
  | MutationState<SelfStudySession, Error, StartSelfStudyInput>
  | undefined {
  const mutations = useQueryClient().getMutationCache();
  const subscribe = useCallback(
    (onChange: () => void) => mutations.subscribe(onChange),
    [mutations],
  );
  // A mutation's state is a new object on every change, so the same state is the same snapshot.
  const read = () =>
    mutations.findAll({ mutationKey: startMutationKey }).at(-1)?.state as
      | MutationState<SelfStudySession, Error, StartSelfStudyInput>
      | undefined;
  return useSyncExternalStore(subscribe, read, read);
}

const COMBO_SKILLS: readonly SelfStudySkill[] = [
  "Grammar",
  "Vocabulary",
  "Reading",
];

/**
 * What the student sees between tapping a skill on the Learning Hub and the first question: the shape of the practice screen at
 * once, instead of a spinner on a card they have already left. The start itself runs in {@link useStartSelfStudy}; this screen
 * only follows it and moves on to the session when it is there. An address that no start belongs to goes back to the Hub with
 * the skill picked out.
 */
export function StartingSet({ skill }: { skill: SelfStudySkill }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { start } = useStartSelfStudy();
  const [openedAt] = useState(() => Date.now());
  const Icon = SELF_STUDY_SKILL_ICONS[skill];
  const rawThen = searchParams.get("then");
  const thenSkill = COMBO_SKILLS.includes(rawThen as SelfStudySkill)
    ? (rawThen as SelfStudySkill)
    : undefined;

  const latest = useLatestStart();
  const current =
    latest && latest.submittedAt >= openedAt - FRESH_MS ? latest : null;

  useEffect(() => {
    if (current?.status === "success" && current.data) {
      const next = new URLSearchParams({ session: String(current.data.id) });
      if (thenSkill) next.set("then", thenSkill);
      navigate(`/student/self-study?${next.toString()}`, {
        replace: true,
      });
    } else if (!current) {
      navigate(`/student/learning?skill=${skill}`, { replace: true });
    }
  }, [current, navigate, skill, thenSkill]);

  if (current?.status === "error") {
    return (
      <ErrorState
        error={current.error}
        onRetry={() =>
          start(
            current.variables ?? { skill },
            thenSkill ? { then: thenSkill } : undefined,
          )
        }
      />
    );
  }

  return (
    <section
      data-self-study-starting={skill}
      aria-live="polite"
      aria-busy="true"
      className={`${PRACTICE_CARD} space-y-5 p-5 sm:p-7`}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon size={20} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-[var(--blue-950)]">
            {t("selfStudy:starting.title", {
              skill: t(`selfStudy:skills.${skill}`),
            })}
          </h2>
          <p className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Loader2 size={13} className="animate-spin" aria-hidden />
            {t("selfStudy:starting.hint")}
          </p>
        </div>
      </div>
      <div className="space-y-3" aria-hidden>
        <div className="h-5 w-3/4 animate-pulse rounded-md bg-slate-100" />
        <div className="h-5 w-1/2 animate-pulse rounded-md bg-slate-100" />
        <div className="grid gap-2.5 pt-2 sm:grid-cols-2">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-12 animate-pulse rounded-xl border border-slate-100 bg-slate-50"
            />
          ))}
        </div>
      </div>
    </section>
  );
}
