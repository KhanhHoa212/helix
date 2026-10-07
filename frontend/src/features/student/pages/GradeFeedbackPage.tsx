import {
  ArrowLeft,
  Award,
  Calendar,
  Clock,
  ExternalLink,
  FileCheck,
  Info,
  MessageSquare,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, PageHeader, StatusBadge } from "@/components/ui";
import {
  ErrorState,
  SkeletonState,
  UnavailableState,
} from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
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
      {/* Back Navigation & Header */}
      <div>
        <div className="flex items-center gap-3 mb-3">
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate("/student/grades")}
            className="text-ink-muted hover:text-ink"
          >
            Back to grades
          </Button>
          <span className="text-ink-subtle">·</span>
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

        <PageHeader
          eyebrow={`STUDENT · EVALUATION · ${assignment.className?.toUpperCase()}`}
          title={assignment.title}
          description={`Skill area: ${assignment.skillAreaName} · Maximum Score: ${assignment.maxScore} pts`}
          meta={<StatusBadge status="Returned" />}
        />
      </div>

      {/* Main Score & Feedback Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
        {/* Score Summary Box */}
        <div className="rounded-xl border border-line bg-white p-6 shadow-xs text-center space-y-3">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Award size={32} />
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-subtle block">
              Final Score
            </span>
            <div className="mt-1 flex items-baseline justify-center gap-1.5">
              <strong className="text-4xl font-extrabold text-ink">
                {grade.score}
              </strong>
              <span className="text-sm font-semibold text-ink-subtle">
                / {assignment.maxScore}
              </span>
            </div>
            <span className="inline-block mt-2 rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-bold text-emerald-800">
              {percentage}% Achieved
            </span>
          </div>

          <div className="pt-4 border-t border-line text-left text-xs text-ink-muted space-y-2">
            {submission.submittedAt && (
              <div className="flex items-center gap-2">
                <Clock size={14} className="text-ink-subtle shrink-0" />
                <span>
                  Submitted:{" "}
                  {new Date(submission.submittedAt).toLocaleDateString()}
                </span>
              </div>
            )}
            {grade.gradedAt && (
              <div className="flex items-center gap-2">
                <Calendar size={14} className="text-ink-subtle shrink-0" />
                <span>
                  Graded: {new Date(grade.gradedAt).toLocaleDateString()}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Mentor Feedback Box (2 Cols) */}
        <div className="md:col-span-2 space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5 text-emerald-900 border-b border-emerald-200/60 pb-3">
              <MessageSquare size={18} />
              <h2 className="text-base font-extrabold">
                Mentor Written Feedback
              </h2>
            </div>

            <div className="text-sm text-emerald-950 leading-relaxed italic whitespace-pre-wrap pl-2 border-l-2 border-emerald-400">
              "{grade.feedback || "Good effort on this assignment."}"
            </div>
          </div>

          {/* Change Reason Banner (SRS BR-25/26) */}
          {grade.changeReason && (
            <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900">
              <Info size={18} className="text-blue-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold block text-blue-950 mb-0.5">
                  Grade Adjustment Record
                </strong>
                <p className="leading-relaxed">
                  Reason for grade modification: <em>"{grade.changeReason}"</em>
                </p>
              </div>
            </div>
          )}

          {/* Quick Actions */}
          <div className="flex flex-wrap gap-3 pt-2">
            <Button
              variant="secondary"
              icon={ArrowLeft}
              onClick={() => navigate("/student/grades")}
            >
              All grades & progress
            </Button>
            <Button
              variant="ghost"
              icon={FileCheck}
              onClick={() => navigate(`/student/assignments/${assignment.id}`)}
            >
              Review your submission
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
