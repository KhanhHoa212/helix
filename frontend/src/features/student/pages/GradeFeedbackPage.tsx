import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, StatusBadge } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import {
  findCachedAssignment,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";

export default function GradeFeedbackPage() {
  const { assignmentId } = useParams();
  const assignmentIdNumber = Number(assignmentId);
  const validId =
    /^\d+$/.test(assignmentId ?? "") &&
    Number.isSafeInteger(assignmentIdNumber) &&
    assignmentIdNumber > 0;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation("studentAssignments");

  const cached = validId
    ? findCachedAssignment(queryClient, assignmentIdNumber)
    : null;

  const resource = useApiResource(
    async (signal) => {
      const page = await assignmentsApi.list(
        { assignmentId: assignmentIdNumber, pageNumber: 1, pageSize: 1 },
        { signal },
      );
      return (
        pageItems(page).find(
          (item) => String(item.id) === String(assignmentId),
        ) || null
      );
    },
    [assignmentIdNumber],
    {
      enabled: validId,
      queryKey: studentClassKeys.assignment(assignmentIdNumber),
      staleTime: 60_000,
      initialData: cached?.data,
      initialDataUpdatedAt: cached?.updatedAt,
    },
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
    staleTime: 60_000,
    retry: false,
  });

  if (resource.loading) {
    return (
      <main className="mx-auto min-w-0 max-w-[1440px]">
        <SkeletonState rows={4} />
      </main>
    );
  }
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;

  const assignment = resource.data;
  const submission = assignment?.currentSubmission;
  const grade = submission?.currentGrade;

  const back = assignment
    ? assignment.sessionId
      ? `${studentSlotPath(assignment.classId, assignment.sessionId)}?view=tasks`
      : `/student/classes/${assignment.classId}?view=tasks`
    : "/student/courses";
  const original = assignment
    ? `/student/assignments/${assignment.id}${assignment.hasInteractiveExercise ? "/exercise" : ""}`
    : "/student/courses";

  const gradePercent =
    grade && assignment && assignment.maxScore > 0
      ? Math.round((grade.score / assignment.maxScore) * 100)
      : null;

  return (
    <main className="mx-auto min-w-0 max-w-[1440px] space-y-5 pb-20 lg:pb-8">
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <Link
            to={back}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg pr-2 font-medium text-ink-muted transition-colors hover:text-brand-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t("backToClassGrades")}</span>
          </Link>
          {assignment?.className && (
            <>
              <span aria-hidden="true" className="text-ink-subtle">
                ·
              </span>
              <span className="font-semibold text-ink">
                {assignment.className}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-ink">
            {assignment?.title || t("workspaceGrades")}
          </h1>
          {submission && <StatusBadge status={submission.status} />}
        </div>
      </header>

      <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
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
            <div className="grid min-w-0 md:grid-cols-[260px_minmax(0,1fr)] md:divide-x md:divide-line">
              <div className="space-y-5 p-5">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-xs">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                      {t("workspaceGrade")}
                    </p>
                    <p className="mt-0.5 flex items-baseline gap-1.5 text-2xl font-bold tabular-nums text-ink">
                      <span>{grade.score}</span>
                      <span className="text-sm font-normal text-ink-muted">
                        / {assignment.maxScore}
                      </span>
                      {gradePercent !== null && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                          {gradePercent}%
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <dl className="space-y-3 border-t border-line pt-4 text-xs">
                  <div>
                    <dt className="text-ink-muted">{t("submittedAt")}</dt>
                    <dd className="mt-1 font-medium tabular-nums text-ink">
                      {formatDateTime(submission.submittedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">{t("gradeDate")}</dt>
                    <dd className="mt-1 font-medium tabular-nums text-ink">
                      {formatDateTime(grade.gradedAt)}
                    </dd>
                  </div>
                </dl>
              </div>
              <div className="min-w-0 space-y-5 border-t border-line p-5 md:border-t-0">
                <section>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                    {t("workspaceFeedback")}
                  </h2>
                  <p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
                    {grade.feedback || "—"}
                  </p>
                </section>
                {grade.changeReason && (
                  <section className="border-t border-line pt-4">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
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
                      <h2 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                        {t("practiceFeedback")}
                      </h2>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">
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
            <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-muted/30 px-5 py-3.5">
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
    </main>
  );
}
