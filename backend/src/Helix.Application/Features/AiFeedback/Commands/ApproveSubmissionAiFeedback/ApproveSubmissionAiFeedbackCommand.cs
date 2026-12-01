using Helix.Application.Common.Security;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.ApproveSubmissionAiFeedback;

/// <summary>
/// The assigned mentor reviews the AI essay feedback, optionally edits it, and releases it to
/// the student. Calling it again replaces the released content (re-edit after approval).
/// AI scores are never released: the mentor's grade is the only score a student sees (BR-29).
/// </summary>
public record ApproveSubmissionAiFeedbackCommand(
    long SubmissionId,
    string? OverallFeedback,
    IReadOnlyList<ReleasedEssayQuestionFeedback> Questions,
    DateTimeOffset ExpectedUpdatedAt,
    bool NotifyStudent = true) : IRequest<SubmissionAiFeedbackReviewResult>, IAuditableCommand
{
    public string AuditAction => "SubmissionAiFeedback.Approved";
    public string? AuditEntityType => "Submission";
    public string? AuditEntityId => SubmissionId.ToString(System.Globalization.CultureInfo.InvariantCulture);
}

public record ReleasedEssayQuestionFeedback(
    string QuestionId,
    string EvaluationSummary,
    IReadOnlyList<string>? Strengths,
    IReadOnlyList<string>? Improvements,
    IReadOnlyList<string>? GrammarIssues,
    IReadOnlyList<string>? VocabularyNotes,
    string? ContentAnalysis);

public record SubmissionAiFeedbackReviewResult(
    long SubmissionId,
    AiFeedbackReviewStatus ReviewStatus,
    DateTimeOffset ReviewedAt,
    DateTimeOffset UpdatedAt);
