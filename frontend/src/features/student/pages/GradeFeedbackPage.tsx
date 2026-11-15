import {
  ArrowLeft,
  Award,
  Calendar,
  Clock,
  ExternalLink,
  FileCheck,
  Info,
  MessageSquare,
  Sparkles,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, PageHeader, StatusBadge } from "@/components/ui";
import {
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";

export default function GradeFeedbackPage() {
  const { assignmentId } = useParams();
  const navigate = useNavigate();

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

  if (!assignment || !submission || !grade || submission.status !== "Returned")
    return (
      <div className="grid min-h-72 place-content-center place-items-center gap-4 p-8 text-center text-ink max-w-lg mx-auto">
        <div className="h-14 w-14 rounded-2xl bg-amber-50 text-amber-600 grid place-items-center">
          <Clock size={28} />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold">Grade is not available yet</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Your score and mentor evaluation comments will appear once your mentor completes grading and returns the assignment.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate("/student/grades")}>
            Back to grades
          </Button>
          {assignment && (
            <Button variant="light" onClick={() => navigate(`/student/assignments/${assignment.id}`)}>
              View assignment
            </Button>
          )}
        </div>
      </div>
    );

  const percentage = Math.round(
    (grade.score / (assignment.maxScore || 100)) * 100,
  );

  return (
    <main className="grid gap-6 max-w-4xl">
      {/* Back Navigation Bar */}
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          variant="ghost"
          icon={ArrowLeft}
          onClick={() => navigate("/student/grades")}
          className="text-slate-600 hover:text-slate-900"
        >
          Back to grades
        </Button>
        <span className="text-slate-300">·</span>
        <Button
          size="sm"
          variant="ghost"
          icon={ExternalLink}
          onClick={() => navigate(`/student/assignments/${assignment.id}`)}
          className="text-brand-700 hover:text-brand-900"
        >
          View original assignment
        </Button>
      </div>

      {/* Standardized PageHeader */}
      <PageHeader
        eyebrow={`STUDENT · EVALUATION · ${assignment.className?.toUpperCase()}`}
        title={assignment.title}
        description={`Skill area: ${assignment.skillAreaName || "General English"} · Maximum score: ${assignment.maxScore} pts`}
        actions={<StatusBadge status="Returned" />}
      />

      {/* Main Score & Feedback Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
        {/* Score Summary Box */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm text-center space-y-4">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10 shadow-xs">
            <Award size={32} />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
              Final Official Score
            </span>
            <div className="mt-1.5 flex items-baseline justify-center gap-1.5">
              <strong className="text-4xl font-extrabold text-slate-900 tabular-nums">
                {grade.score}
              </strong>
              <span className="text-base font-semibold text-slate-400">
                / {assignment.maxScore}
              </span>
            </div>
            <span className="inline-block mt-2.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-bold text-emerald-700">
              {percentage}% Achieved
            </span>
          </div>

          <div className="pt-4 border-t border-slate-100 text-left text-xs text-slate-500 space-y-2">
            {submission.submittedAt && (
              <div className="flex items-center gap-2">
                <Clock size={14} className="text-slate-400 shrink-0" />
                <span>
                  Submitted:{" "}
                  {new Date(submission.submittedAt).toLocaleDateString()}
                </span>
              </div>
            )}
            {grade.gradedAt && (
              <div className="flex items-center gap-2">
                <Calendar size={14} className="text-slate-400 shrink-0" />
                <span>
                  Graded: {new Date(grade.gradedAt).toLocaleDateString()}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Mentor Feedback Box (2 Cols) */}
        <div className="md:col-span-2 space-y-4">
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5 text-emerald-900 border-b border-emerald-200/60 pb-3">
              <MessageSquare size={18} className="text-emerald-700" />
              <h2 className="text-base font-extrabold">
                Mentor Written Feedback
              </h2>
            </div>

            <div className="text-sm text-emerald-950 leading-relaxed italic whitespace-pre-wrap pl-3 border-l-2 border-emerald-500 font-medium">
              "{grade.feedback || "Good effort on this assignment."}"
            </div>
          </div>

          {/* Change Reason Banner (SRS BR-25/26) */}
          {grade.changeReason && (
            <div className="flex items-start gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-5 text-xs text-blue-900 shadow-2xs">
              <Info size={18} className="text-blue-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold block text-blue-950 mb-0.5">
                  Grade Adjustment Record
                </strong>
                <p className="leading-relaxed text-blue-900">
                  Reason for grade modification: <em>"{grade.changeReason}"</em>
                </p>
              </div>
            </div>
          )}

          {aiFeedbackQuery.data?.overallFeedback && (
            <div className="rounded-2xl border border-brand-200 bg-brand-50/50 p-5 space-y-2 text-xs text-brand-950 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-brand-900">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-brand-600" />
                  <span>AI Educational Insights</span>
                  <span className="text-[10px] font-semibold text-brand-700 bg-brand-100 px-2 py-0.5 rounded-full">
                    Assistive Summary
                  </span>
                </div>
                {aiFeedbackQuery.data.suggestedScore != null && (
                  <span className="text-xs font-semibold text-brand-800 bg-white/70 px-2 py-0.5 rounded-md border border-brand-200/60">
                    AI Suggested: {aiFeedbackQuery.data.suggestedScore} / {assignment.maxScore} pts
                  </span>
                )}
              </div>
              <p className="leading-relaxed whitespace-pre-wrap">
                {aiFeedbackQuery.data.overallFeedback}
              </p>
            </div>
          )}

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-200/80">
            {assignment.hasInteractiveExercise ? (
              <Button
                variant="primary"
                icon={Sparkles}
                onClick={() =>
                  navigate(`/student/assignments/${assignment.id}/exercise`)
                }
                className="font-bold shadow-xs"
              >
                Review Quiz Answers & Explanations
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={FileCheck}
                onClick={() =>
                  navigate(`/student/assignments/${assignment.id}`)
                }
                className="font-bold shadow-xs"
              >
                Review Submitted Essay & Files
              </Button>
            )}
            <Button
              variant="secondary"
              icon={ArrowLeft}
              onClick={() => navigate("/student/grades")}
            >
              All grades & progress
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
