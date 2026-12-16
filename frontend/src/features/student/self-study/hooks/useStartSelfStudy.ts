import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { selfStudyApi } from "../api/selfStudyApi";
import { sessionKey } from "../components/SelfStudyPlayer";
import { nextSessionSize } from "./useDailyPlan";
import type { SelfStudySkill, StartSelfStudyInput } from "../types";

/** The key every start of a set from outside the self-study page runs under, so the screen waiting for it can follow it. */
export const startMutationKey = ["self-study", "start"] as const;

export interface StartSelfStudyOptions {
  /** Follow-up skill for a 2-part combo (carried as `?then=` through `StartingSet` to `SelfStudyPage`). */
  then?: SelfStudySkill;
}

/**
 * Starts a self-study session from outside the self-study page (the Learning Hub or Overview) and opens it at its first
 * question: one tap, no stop on the self-study home. The tap moves to the practice screen at once (`StartingSet`, which
 * waits for the session and then replaces itself with it), so the 1-2 seconds the server needs are spent on the screen
 * the student is going to. The server returns the skill's open session when there is one, so this also continues a set
 * that was left open. The size follows today's goal (nextSessionSize); the server ignores it for Reading.
 */
export function useStartSelfStudy() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const start = useMutation({
    mutationKey: startMutationKey,
    mutationFn: (input: StartSelfStudyInput) =>
      selfStudyApi.start({
        ...input,
        questionCount: input.questionCount ?? nextSessionSize(queryClient),
      }),
    onSuccess: (session) => {
      // Only a new session carries a notice (why it holds earlier or easier questions).
      if (session.notice)
        toast.info(
          t(`selfStudy:notices.${session.notice}`, {
            count: session.newQuestionCount ?? 0,
            level: session.practiceLevel,
          }),
        );
      queryClient.setQueryData(sessionKey(session.id), session);
      void queryClient.invalidateQueries({
        queryKey: ["self-study", "overview"],
      });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  return {
    start: (input: StartSelfStudyInput, options?: StartSelfStudyOptions) => {
      // The practice screen first, the answer of the server when it comes: nothing is waited for on the page being left.
      const params = new URLSearchParams();
      if (input.skill) params.set("starting", input.skill);
      if (options?.then) params.set("then", options.then);
      navigate(`/student/self-study?${params.toString()}`);
      start.mutate(input);
    },
    isStarting: start.isPending,
    /** The skill being started, so only its card shows the wait. */
    startingSkill: start.isPending ? (start.variables?.skill ?? null) : null,
  };
}
