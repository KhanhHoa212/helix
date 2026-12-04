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
/// <param name="Scored">Whether an answer here counts toward the practice level: a question met for the first time at the session's level
/// (approved, or AI that passed the gate). Known before answering, so the screen can say so.</param>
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
    bool Reported,
    bool Scored);

public sealed record SelfStudyPassageDto(string Title, string Text);

/// <param name="Notice">Only on the reply that created the session, never stored: NewQuestionsPreparing when the session had to fall
/// back on easier or earlier questions and the AI is writing more, NewQuestionsLimit when it could not be asked to.</param>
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
    IReadOnlyList<SelfStudyItemDto> Items,
    string? Notice = null,
    int? NewQuestionCount = null,
    SelfStudyOutcomeDto? Outcome = null,
    bool ReviewOnly = false);

/// <summary>What a finished session amounted to. Sent with an ended session, never with an open one.</summary>
/// <param name="Counted">Enough new questions at the session's level (approved or gated AI) for the session to count toward the
/// practice level.</param>
/// <param name="ScoredCount">Those questions answered, and below the ones right.</param>
/// <param name="Level">Null when it was not worked out (only the session's own reads give it).</param>
/// <param name="ProfileCounted">Enough of them were approved questions for the session to count toward the profile's score too.</param>
public sealed record SelfStudyOutcomeDto(
    bool Counted,
    int ScoredCount,
    int ScoredCorrect,
    SelfStudyLevelProgressDto? Level,
    IReadOnlyList<SelfStudyLabelResultDto> Labels,
    bool ProfileCounted = false);

/// <param name="Level">The level the next session of the skill will have.</param>
/// <param name="NextLevel">The level above it, or null when self-study goes no higher for now.</param>
/// <param name="Answered">Answers counted so far at <paramref name="Level"/>, out of <paramref name="Window"/>.</param>
/// <param name="Correct">Of them, the right ones; <paramref name="NeededCorrect"/> of a full window move practice up.</param>
/// <param name="Sessions">The sessions those answers come from; moving up needs <paramref name="MinSessions"/>.</param>
/// <param name="Moved">+1 when the latest answers just moved practice up, -1 down, 0 otherwise.</param>
/// <param name="MeasuredLevel">The skill's measured placement level when known, or null when unmeasured.</param>
/// <param name="CappedByPlacement">True when practice is capped by the +LevelReach ceiling below C2.</param>
/// <param name="ReadyForPlacementRetake">True when capped by placement and the student has mastered the ceiling level.</param>
public sealed record SelfStudyLevelProgressDto(
    string Level,
    string? NextLevel,
    int Answered,
    int Correct,
    int Window,
    int NeededCorrect,
    int Sessions,
    int MinSessions,
    int Moved,
    string? MeasuredLevel = null,
    bool CappedByPlacement = false,
    bool ReadyForPlacementRetake = false);

public sealed record SelfStudyLabelResultDto(string Label, int Correct, int Answered);

public static class SelfStudyNotices
{
    public const string NewQuestionsPreparing = "NewQuestionsPreparing";
    public const string NewQuestionsLimit = "NewQuestionsLimit";
    /// <summary>Fewer new questions at the level were left than the student asked for; the rest are review or easier.</summary>
    public const string FewNewQuestions = "FewNewQuestions";
}


public sealed record SelfStudyAnswerResultDto(
    SelfStudyItemDto Item,
    string Status,
    int AnsweredCount,
    int CorrectCount,
    DateTimeOffset? EndedAt);

/// <summary>Turns stored sessions into what the student may see. The only place the answer key leaves the server.</summary>
public static class SelfStudyViews
{
    public static SelfStudyItemDto Item(SelfStudyItem item, bool reported, string practiceLevel)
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
            question.Options.Select(o => new SelfStudyOptionDto(o.Key, o.Content)).ToList(), answer, reported,
            SelfStudyScoring.Scores(item, practiceLevel));
    }

    /// <param name="level">The practice-level progress, for an ended session whose caller worked it out.</param>
    public static SelfStudySessionDto Session(SelfStudySession session, IReadOnlySet<long> reportedVersionIds,
        SelfStudyLevelProgressDto? level = null)
    {
        var items = session.Items.OrderBy(i => i.Position).ToList();
        var passage = SelfStudySnapshots.Passage(session.PassageJson);
        var focus = session.FocusLabelKey is null
            ? null
            : items.FirstOrDefault(i => i.DetailLabelKey == session.FocusLabelKey)?.DetailLabel;
        return new SelfStudySessionDto(session.Id, session.Skill, session.PracticeLevel, session.Status, session.ReasonCode, focus,
            session.QuestionCount, items.Count(i => i.AnsweredAt is not null), session.CorrectCount, session.CreatedAt, session.EndedAt,
            passage is null ? null : new SelfStudyPassageDto(passage.Title, passage.Text),
            items.Select(i => Item(i, reportedVersionIds.Contains(i.QuestionVersionId), session.PracticeLevel)).ToList(),
            Outcome: Outcome(session, level), ReviewOnly: IsReviewOnly(session));
    }

    /// <summary>
    /// Every question is review, so nothing in the session counts: the bank had nothing new left for the student. Practising the
    /// mistakes of a session is review by design and is not meant here.
    /// </summary>
    public static bool IsReviewOnly(SelfStudySession session) =>
        session.ReasonCode != SelfStudyReasons.RetryMistakes && session.Items.Count > 0 && session.Items.All(i => i.IsReview);

    /// <summary>The outcome of an ended session, from its own items; <paramref name="level"/> comes from the student's history.</summary>
    public static SelfStudyOutcomeDto? Outcome(SelfStudySession session, SelfStudyLevelProgressDto? level, SelfStudyPolicy? policy = null)
    {
        if (session.Status == SelfStudyStatuses.InProgress) return null;
        var rules = policy ?? SelfStudyPolicy.Default;
        var (scored, scoredCorrect) = SelfStudyScoring.Tally(session.Items, session.PracticeLevel);
        var (profileScored, _) = SelfStudyScoring.TallyProfile(session.Items, session.PracticeLevel);
        var labels = session.Items
            .Where(i => i.AnsweredAt is not null && i.DetailLabelKey is not null && i.DetailLabel is not null)
            .GroupBy(i => i.DetailLabelKey!)
            .Select(g => new SelfStudyLabelResultDto(g.First().DetailLabel!, g.Count(i => i.IsCorrect == true), g.Count()))
            .OrderBy(l => (decimal)l.Correct / l.Answered).ThenBy(l => l.Label, StringComparer.Ordinal)
            .ToList();
        var completed = session.Status == SelfStudyStatuses.Completed;
        return new SelfStudyOutcomeDto(completed && scored >= rules.MinScoredAnswers,
            scored, scoredCorrect, level, labels, completed && profileScored >= rules.MinScoredAnswers);
    }

    /// <summary>
    /// Which of these items' questions the student has already reported, asking the database only when one of them is review. A
    /// report needs an answer, and a question that was answered is never new again, so a set of new questions cannot hold a
    /// reported one: the round trip (about 85 ms on the shared database) is skipped for them.
    /// </summary>
    public static Task<HashSet<long>> ReportedAmongReviewAsync(IApplicationDbContext db, long studentId, IEnumerable<SelfStudyItem> items,
        CancellationToken cancellationToken)
    {
        var review = items.Where(i => i.IsReview).Select(i => i.QuestionVersionId).ToList();
        return review.Count == 0 ? Task.FromResult(new HashSet<long>()) : ReportedAsync(db, studentId, review, cancellationToken);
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
