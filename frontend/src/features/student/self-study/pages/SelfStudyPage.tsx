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

const positiveId = (value: string | null): number | null => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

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
  const fromSessionId = positiveId(searchParams.get("fromSessionId"));

  const start = useMutation({
    mutationFn: selfStudyApi.start,
    onSuccess: (session) => {
      queryClient.setQueryData(sessionKey(session.id), session);
      void queryClient.invalidateQueries({
        queryKey: ["self-study", "overview"],
      });
      setSearchParams({ session: String(session.id) });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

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
      key={sessionId ? `session-${sessionId}` : reviewing ? "review" : "home"}
      className="h-full overflow-y-auto bg-canvas px-[clamp(16px,2.5vw,48px)] pb-12 pt-4 max-md:pb-[90px]"
    >
      <div className="mx-auto w-full max-w-[1480px] space-y-3">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={back.go}>
          {back.label}
        </Button>

        {sessionId ? (
          <SelfStudyPlayer
            sessionId={sessionId}
            onExit={goHome}
            onStartAgain={(input) => start.mutate(input)}
            isStarting={start.isPending}
          />
        ) : reviewing ? (
          <MistakeReview fromSessionId={fromSessionId} onExit={back.go} />
        ) : (
          <SelfStudyHome
            preselectedSkill={searchParams.get("skill")}
            onOpenSession={(id) => setSearchParams({ session: String(id) })}
            onStart={(input) => start.mutate(input)}
            isStarting={start.isPending}
            onReviewMistakes={() => setSearchParams({ review: "1" })}
          />
        )}
      </div>
    </div>
  );
}
