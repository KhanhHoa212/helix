import { ArrowLeft } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, StatusBadge } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";

export default function GradeFeedbackPage() {
  const { assignmentId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation("studentAssignments");

  const resource = useApiResource(
    async (signal) => {
      const page = await assignmentsApi.list(
        { assignmentId: Number(assignmentId), pageNumber: 1, pageSize: 1 },
        { signal },
      );
      return (
        pageItems(page).find(
          (item) => String(item.id) === String(assignmentId),
        ) || null
      );
    },
    [assignmentId],
  );

  const aiFeedbackQuery = useQuery({
    queryKey: ["student-grade-ai-feedback", assignmentId],
    queryFn: ({ signal }) => {
      const subId = resource.data?.currentSubmission?.id;
      if (!subId) throw new Error("No submission");
      return submissionAiFeedbackApi.getAiFeedback(subId, signal);
    },
    enabled: Boolean(
      resource.data?.hasInteractiveExercise &&
        resource.data?.currentSubmission?.id,
    ),
    retry: false,
  });

  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;

  const assignment = resource.data;
  const submission = assignment?.currentSubmission;
  const grade = submission?.currentGrade;

  const back = assignment
    ? assignment.sessionId
      ? `${studentSlotPath(assignment.classId, assignment.sessionId)}?tab=grades`
      : `/student/classes/${assignment.classId}?tab=grades`
    : "/student/courses";
  const original = assignment
    ? `/student/assignments/${assignment.id}${assignment.hasInteractiveExercise ? "/exercise" : ""}`
    : "/student/courses";
  return (
    <section className="mx-auto min-w-0 max-w-6xl overflow-hidden rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
      <header className="border-b border-[var(--blue-100)] p-4 sm:p-5">
        <Button
          size="sm"
          variant="outline"
          icon={ArrowLeft}
          className="bg-white"
          onClick={() => navigate(back)}
        >
          {t("backToClassGrades")}
        </Button>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">{assignment?.className}</p>
            <h1 className="mt-1 break-words text-xl font-bold text-[var(--blue-950)]">
              {assignment?.title || t("workspaceGrades")}
            </h1>
          </div>
          {submission && <StatusBadge status={submission.status} />}
        </div>
      </header>
      {!assignment ||
      !submission ||
      !grade ||
      submission.status !== "Returned" ? (
        <div className="space-y-3 p-5">
          <p className="text-sm text-ink-muted">{t("workspaceGradesHint")}</p>
          {assignment && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate(original)}
            >
              {t("workspaceViewAssignment")}
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="grid min-w-0 md:grid-cols-[240px_minmax(0,1fr)] md:divide-x md:divide-line">
            <div className="space-y-4 p-4 sm:p-5">
              <div>
                <p className="text-xs text-ink-muted">{t("workspaceGrade")}</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums text-brand-800">
                  {grade.score}
                  <span className="text-base font-normal text-ink-muted">
                    {" "}
                    / {assignment.maxScore}
                  </span>
                </p>
              </div>
              <dl className="space-y-3 border-t border-line pt-4 text-xs">
                <div>
                  <dt className="text-ink-muted">{t("submittedAt")}</dt>
                  <dd className="mt-1 text-ink">
                    {formatDateTime(submission.submittedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">{t("gradeDate")}</dt>
                  <dd className="mt-1 text-ink">
                    {formatDateTime(grade.gradedAt)}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="min-w-0 space-y-5 border-t border-line p-4 sm:p-5 md:border-t-0">
              <section>
                <h2 className="text-sm font-semibold">
                  {t("workspaceFeedback")}
                </h2>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-ink-muted">
                  {grade.feedback || "—"}
                </p>
              </section>
              {grade.changeReason && (
                <section className="border-t border-line pt-4">
                  <h2 className="text-sm font-semibold">
                    {t("gradeChangeReason")}
                  </h2>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-muted">
                    {grade.changeReason}
                  </p>
                </section>
              )}
              {aiFeedbackQuery.data?.overallFeedback &&
                aiFeedbackQuery.data.overallFeedback.trim() !==
                  (grade.feedback ?? "").trim() && (
                  <section className="border-t border-line pt-4">
                    <h2 className="text-sm font-semibold">
                      {t("practiceFeedback")}
                    </h2>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-muted">
                      {aiFeedbackQuery.data.overallFeedback}
                    </p>
                  </section>
                )}
              {aiFeedbackQuery.isError && (
                <ErrorState
                  error={aiFeedbackQuery.error}
                  onRetry={() => void aiFeedbackQuery.refetch()}
                />
              )}
            </div>
          </div>
          <footer className="flex flex-wrap justify-end gap-2 border-t border-line p-4">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate(back)}
            >
              {t("backToClassGrades")}
            </Button>
            <Button size="sm" onClick={() => navigate(original)}>
              {t("reviewSubmittedWork")}
            </Button>
          </footer>
        </>
      )}
    </section>
  );
}
