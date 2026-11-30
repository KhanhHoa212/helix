using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy;

public sealed record SelfStudyOptionDto(string Key, string Content);

public sealed record SelfStudyExplanationDto(string Rationale, string? EvidenceQuote, string? CommonMistakeNote);

/// <summary>What is revealed once, and only once, a question is answered.</summary>
public sealed record SelfStudyAnswerDto(
    IReadOnlyList<string> SelectedKeys,
    bool IsCorrect,
    IReadOnlyList<string> CorrectKeys,
    SelfStudyExplanationDto Explanation,
    DateTimeOffset AnsweredAt);

/// <param name="Source">Approved, or AiDraft (shown to the student as "made by AI, not yet checked").</param>
/// <param name="Label">The knowledge point. Only after answering: before that it would be a hint.</param>
public sealed record SelfStudyItemDto(
    long Id,
    int Position,
    string Prompt,
    string Instructions,
    string Type,
    string? Level,
    string Source,
    bool IsReview,
    string? Label,
    IReadOnlyList<SelfStudyOptionDto> Options,
    SelfStudyAnswerDto? Answer,
    bool Reported);

public sealed record SelfStudyPassageDto(string Title, string Text);

public sealed record SelfStudySessionDto(
    long Id,
    string Skill,
    string PracticeLevel,
    string Status,
    string Reason,
    string? FocusLabel,
    int QuestionCount,
    int AnsweredCount,
    int CorrectCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset? EndedAt,
    SelfStudyPassageDto? Passage,
    IReadOnlyList<SelfStudyItemDto> Items);

public sealed record SelfStudyAnswerResultDto(
    SelfStudyItemDto Item,
    string Status,
    int AnsweredCount,
    int CorrectCount,
    DateTimeOffset? EndedAt);

/// <summary>Turns stored sessions into what the student may see. The only place the answer key leaves the server.</summary>
public static class SelfStudyViews
{
    public static SelfStudyItemDto Item(SelfStudyItem item, bool reported)
    {
        var question = SelfStudySnapshots.Question(item.SnapshotJson);
        var answer = item.AnsweredAt is { } answeredAt
            ? new SelfStudyAnswerDto(
                SelfStudySnapshots.Keys(item.SelectedKeysJson) ?? [],
                item.IsCorrect == true,
                question.CorrectKeys,
                new SelfStudyExplanationDto(question.Explanation.Rationale, question.Explanation.EvidenceQuote,
                    question.Explanation.CommonMistakeNote),
                answeredAt)
            : null;

        return new SelfStudyItemDto(item.Id, item.Position, question.Prompt, question.Instructions, question.Type, question.Cefr,
            item.Source, item.IsReview, answer is null ? null : item.DetailLabel,
            question.Options.Select(o => new SelfStudyOptionDto(o.Key, o.Content)).ToList(), answer, reported);
    }

    public static SelfStudySessionDto Session(SelfStudySession session, IReadOnlySet<long> reportedVersionIds)
    {
        var items = session.Items.OrderBy(i => i.Position).ToList();
        var passage = SelfStudySnapshots.Passage(session.PassageJson);
        var focus = session.FocusLabelKey is null
            ? null
            : items.FirstOrDefault(i => i.DetailLabelKey == session.FocusLabelKey)?.DetailLabel;
        return new SelfStudySessionDto(session.Id, session.Skill, session.PracticeLevel, session.Status, session.ReasonCode, focus,
            session.QuestionCount, items.Count(i => i.AnsweredAt is not null), session.CorrectCount, session.CreatedAt, session.EndedAt,
            passage is null ? null : new SelfStudyPassageDto(passage.Title, passage.Text),
            items.Select(i => Item(i, reportedVersionIds.Contains(i.QuestionVersionId))).ToList());
    }

    /// <summary>Which of these questions the student has already reported.</summary>
    public static async Task<HashSet<long>> ReportedAsync(IApplicationDbContext db, long studentId, IEnumerable<long> versionIds,
        CancellationToken cancellationToken)
    {
        var ids = versionIds.Distinct().ToList();
        return (await db.SelfStudyQuestionReports.AsNoTracking()
                .Where(r => r.StudentId == studentId && ids.Contains(r.QuestionVersionId))
                .Select(r => r.QuestionVersionId)
                .ToListAsync(cancellationToken))
            .ToHashSet();
    }
}
