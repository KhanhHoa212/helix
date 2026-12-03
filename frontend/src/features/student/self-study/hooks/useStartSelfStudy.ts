import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { selfStudyApi } from "../api/selfStudyApi";
import { sessionKey } from "../components/SelfStudyPlayer";
import { readSessionSize } from "../sessionSize";
import type { StartSelfStudyInput } from "../types";

/**
 * Starts a self-study session from outside the self-study page (the Learning Hub) and opens it at its first question:
 * one tap, no stop on the self-study home. The server returns the skill's open session when there is one, so this also
 * continues a set that was left open. The size is the one the student chose last; the server ignores it for Reading.
 */
export function useStartSelfStudy() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const start = useMutation({
    mutationFn: (input: StartSelfStudyInput) =>
      selfStudyApi.start({
        ...input,
        questionCount: input.questionCount ?? readSessionSize(),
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
      navigate(`/student/self-study?session=${session.id}`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  return {
    start: (input: StartSelfStudyInput) => start.mutate(input),
    isStarting: start.isPending,
    /** The skill being started, so only its card shows the wait. */
    startingSkill: start.isPending ? (start.variables?.skill ?? null) : null,
  };
}
