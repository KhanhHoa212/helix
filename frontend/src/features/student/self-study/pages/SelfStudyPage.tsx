import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui";
import { toast } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { selfStudyApi } from "../api/selfStudyApi";
import { MistakeReview } from "../components/MistakeReview";
import { SelfStudyHome } from "../components/SelfStudyHome";
import { SelfStudyPlayer, sessionKey } from "../components/SelfStudyPlayer";
import { StartingSet } from "../components/StartingSet";
import { readSessionSize } from "../sessionSize";
import type {
  SelfStudySession,
  SelfStudySkill,
  StartSelfStudyInput,
} from "../types";

const positiveId = (value: string | null): number | null => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const SKILLS: readonly SelfStudySkill[] = ["Grammar", "Vocabulary", "Reading"];
const skillParam = (value: string | null): SelfStudySkill | null =>
  SKILLS.includes(value as SelfStudySkill) ? (value as SelfStudySkill) : null;

/**
 * A combo is two ordinary sessions in a row. The address carries it: `then` names the skill that follows this session, and
 * `prev` the session that came before, so the second result can show both.
 */
export interface ComboStep {
  then?: SelfStudySkill;
  prev?: number;
}

/**
 * The one place for self-study: what is suggested today, a topic to choose, the review of speaking mistakes and the
 * past sessions. The address says which of them is open: ?session=ID, ?review=1, or the home.
 */
export default function SelfStudyPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const sessionId = positiveId(searchParams.get("session"));
  const reviewing = !sessionId && searchParams.get("review") === "1";
  // From the Learning Hub: the practice screen is up while the session is being made (see StartingSet).
  const starting =
    !sessionId && !reviewing ? skillParam(searchParams.get("starting")) : null;
  const fromSessionId = positiveId(searchParams.get("fromSessionId"));
  // A "review this topic" suggestion puts that topic's mistakes first (a topic code, checked by the server).
  const reviewTopic = searchParams.get("topic")?.trim().slice(0, 64) || null;
  const combo: ComboStep = {
    then: skillParam(searchParams.get("then")) ?? undefined,
    prev: positiveId(searchParams.get("prev")) ?? undefined,
  };

  const notify = (session: SelfStudySession) => {
    // Only a new session carries one; it is not kept with the session.
    if (!session.notice) return;
    toast.info(
      t(`selfStudy:notices.${session.notice}`, {
        count: session.newQuestionCount ?? 0,
        level: session.practiceLevel,
      }),
    );
  };

  const start = useMutation({
    mutationFn: ({ input }: { input: StartSelfStudyInput; step?: ComboStep }) =>
      // The size the student chose last; the server ignores it for Reading and for practising mistakes.
      selfStudyApi.start({
        ...input,
        questionCount: input.questionCount ?? readSessionSize(),
      }),
    onSuccess: (session, { step }) => {
      notify(session);
      queryClient.setQueryData(sessionKey(session.id), session);
      void queryClient.invalidateQueries({
        queryKey: ["self-study", "overview"],
      });
      const next: Record<string, string> = { session: String(session.id) };
      if (step?.then) next.then = step.then;
      if (step?.prev) next.prev = String(step.prev);
      setSearchParams(next);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const begin = (input: StartSelfStudyInput, step?: ComboStep) =>
    start.mutate({ input, step });

  const goHome = () => setSearchParams({});
  const back =
    reviewing && fromSessionId
      ? {
          label: t("selfStudy:backToSpeaking"),
          go: () => navigate("/student/learning?category=roleplay"),
        }
      : sessionId || reviewing
        ? { label: t("selfStudy:backToSelfStudy"), go: goHome }
        : {
            label: t("selfStudy:backToHub"),
            go: () => navigate("/student/learning"),
          };

  return (
    <div
      // Each view starts at the top.
      key={
        sessionId
          ? `session-${sessionId}`
          : reviewing
            ? "review"
            : starting
              ? "starting"
              : "home"
      }
      className="h-full overflow-y-auto bg-canvas px-[clamp(16px,2.5vw,48px)] pb-10 pt-3.5 max-md:pb-6"
    >
      <div className="mx-auto w-full max-w-[1480px] space-y-2.5">
        {!sessionId && (
          <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={back.go}>
            {back.label}
          </Button>
        )}

        {sessionId ? (
          <SelfStudyPlayer
            sessionId={sessionId}
            combo={combo}
            onExit={goHome}
            onStart={begin}
            isStarting={start.isPending}
          />
        ) : starting ? (
          <StartingSet skill={starting} />
        ) : reviewing ? (
          <MistakeReview
            fromSessionId={fromSessionId}
            topic={reviewTopic}
            onExit={back.go}
          />
        ) : (
          <SelfStudyHome
            preselectedSkill={searchParams.get("skill")}
            onOpenSession={(id) => setSearchParams({ session: String(id) })}
            onStart={begin}
            isStarting={start.isPending}
            onReviewMistakes={() => setSearchParams({ review: "1" })}
          />
        )}
      </div>
    </div>
  );
}
