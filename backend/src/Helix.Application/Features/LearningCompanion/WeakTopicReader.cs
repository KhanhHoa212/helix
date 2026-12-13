using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion;

/// <summary>Answers on a topic from one source: how many, how many right, and when the latest was given.</summary>
public sealed record TopicAnswers(int Answered, int Correct, DateTimeOffset? LastAt)
{
    public static TopicAnswers None { get; } = new(0, 0, null);
}

/// <summary>The topic's open (not mastered) speaking mistakes.</summary>
/// <param name="Times">How many times they were made in calls.</param>
/// <param name="RecentTimes">
/// The times they were made in the last <see cref="WeakTopicReader.RecentSpeakingDays"/> days, read from the times each mistake keeps
/// (<see cref="AiRecordedMistakeItem.SeenAt"/>, at most five). A mistake that keeps none (not made since they were kept) counts all its
/// times when it was last made within those days.
/// </param>
/// <param name="LastAt">The latest time one of them was made.</param>
public sealed record TopicSpeaking(int Times, int RecentTimes, DateTimeOffset? LastAt)
{
    public static TopicSpeaking None { get; } = new(0, 0, null);
}

/// <summary>
/// How the student does on one topic, with the raw numbers a screen can quote ("you said the past tense wrong 4 times").
/// </summary>
/// <param name="Placement">The latest placement test only.</param>
/// <param name="NeedsReview">
/// Said wrong at least <see cref="WeakTopicReader.MinRecentTimes"/> times lately, or at least three answers with fewer than 60% right
/// (the self-study weak-point rule, <see cref="RecommendationPolicy.MinDetailAnswers"/>).
/// </param>
/// <param name="Priority">How much the topic asks for practice now (see <see cref="WeakTopicReader"/>). Only an order: it has no unit.</param>
public sealed record WeakTopic(
    LearningTopic Topic,
    TopicSpeaking Speaking,
    TopicAnswers SelfStudy,
    TopicAnswers Placement,
    TopicAnswers Workout,
    TopicAnswers ClassExercise,
    bool NeedsReview,
    double Priority)
{
    public int Answered => SelfStudy.Answered + Placement.Answered + Workout.Answered + ClassExercise.Answered;
    public int Correct => SelfStudy.Correct + Placement.Correct + Workout.Correct + ClassExercise.Correct;
}

/// <summary>Answers that name a topic: one question, or the topic row of a mistake review (all its answers on the topic).</summary>
public sealed record TopicResult(string Source, string Topic, int Answered, int Correct, DateTimeOffset At);

/// <summary>
/// One reading of the student's topics (learning-profile plan 3.6, slices 2.4 and 4.3), from the five places that name one: approved
/// self-study questions of the last 90 days, the latest placement test, the open speaking mistakes, and the topic rows of the last 90 days
/// that mistake reviews and returned class exercises write. Read only, no AI.
/// <para>
/// Priority = Σ open mistakes (times made × 0.5^(days since the latest / 21)) + Σ wrong answers (the source's ledger weight × 0.5^(days /
/// 21): self-study 0.4, placement 1.0, review 0.4, class exercise 0.6). A right self-study answer takes its weight off again, but never more than half of what
/// the open mistakes give: recognising a point in a quiz is not saying it right (decision D7), so it lowers the topic and leaves the
/// mistakes as they are.
/// </para>
/// </summary>
public static class WeakTopicReader
{
    /// <summary>How far back self-study answers and mistake reviews are read (the self-study weak-point window).</summary>
    public const int AnswerDays = 90;

    /// <summary>A topic said wrong this many times, the latest within <see cref="RecentSpeakingDays"/> days, needs review.</summary>
    public const int MinRecentTimes = 2;
    public const int RecentSpeakingDays = 30;

    /// <summary>The share of the open mistakes' priority that right self-study answers cannot take away (D7).</summary>
    public const double SpeakingFloor = 0.5;

    public static async Task<IReadOnlyList<WeakTopic>> ReadAsync(IApplicationDbContext db, long studentId, DateTimeOffset now, CancellationToken ct)
    {
        var memoryJson = await db.StudentAiMemories.AsNoTracking()
            .Where(m => m.StudentId == studentId)
            .Select(m => m.LearningMemoryJson)
            .FirstOrDefaultAsync(ct);
        var latest = await db.HasCatalogAuthoringSchemaAsync(ct) ? await LatestPlacementAsync(db, studentId, ct) : null;
        var skillOfArea = latest is null
            ? new Dictionary<int, string?>()
            : SkillOfAreas((await db.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync(ct)).Select(a => (a.Id, a.Name)));
        var answers = await AnswersAsync(db, studentId, now, latest, skillOfArea, ct);
        return Build(AiPracticeJson.Memory(memoryJson).RecordedMistakes, answers.Results, now);
    }

    /// <summary>The answers behind the topics: the self-study weak points' own answers, and every topic result with them.</summary>
    public sealed record TopicAnswerRead(List<SelfStudyHistory.DetailAnswer> SelfStudy, List<TopicResult> Results);

    /// <summary>
    /// Everything the topics need beyond the student's own row, in one statement (UNION ALL), because round trips are the slow part of
    /// the screens that read it: the topic rows of mistake reviews and returned class exercises of the last <see cref="AnswerDays"/> days
    /// (<see cref="LearningEvidence.IsTopicDetail"/>), the self-study answers on knowledge points (the weak-point rule of self-study:
    /// approved questions only, an unreviewed AI question may be wrong; the same rows as
    /// <see cref="SelfStudyHistory.DetailAnswersAsync"/>, which the caller gets back for the weak points) and the labelled answers of the
    /// newest graded placement test, read like the proficiency evidence reads them. A part whose tables are not there yet is left out.
    /// </summary>
    /// <remarks>
    /// Each column of a set operation takes its database type from the parts that have it, so the ledger part comes first: its JSON column
    /// has no counterpart, and the null in the others takes its type from it.
    /// </remarks>
    public static async Task<TopicAnswerRead> AnswersAsync(IApplicationDbContext db, long studentId, DateTimeOffset now,
        GradedPlacement? graded, IReadOnlyDictionary<int, string?> skillOfArea, CancellationToken ct)
    {
        var since = now.AddDays(-AnswerDays);
        var attemptId = graded?.AttemptId ?? 0;
        // Each part is built only when it is used: a table that is not there yet is not touched.
        var reviews = () => db.LearningEvidenceLedger.AsNoTracking()
            .Where(e => e.StudentId == studentId &&
                        (e.Source == EvidenceSources.Workout || e.Source == EvidenceSources.ClassExercise) && e.DetailTag != null
                        && e.Finality == nameof(EvidenceFinality.Engagement) && e.OccurredAt >= since)
            .Select(e => new
            {
                Source = e.Source, Skill = (string?)e.Skill, Topic = e.DetailTag, Json = (string?)e.DetailJson, LabelKey = (string?)null,
                Label = (string?)null, AreaId = (int?)null, IsCorrect = (bool?)null, At = (DateTimeOffset?)e.OccurredAt,
            });
        var selfStudy = () => db.SelfStudyItems.AsNoTracking()
            .Where(i => i.Session.StudentId == studentId && i.AnsweredAt >= since &&
                        i.Source == SelfStudySources.Approved && i.DetailLabelKey != null)
            .Select(i => new
            {
                Source = EvidenceSources.SelfStudy, Skill = (string?)i.Session.Skill, Topic = (string?)null, Json = (string?)null,
                LabelKey = i.DetailLabelKey, Label = i.DetailLabel, AreaId = (int?)null, IsCorrect = i.IsCorrect, At = i.AnsweredAt,
            });
        var placement = () =>
            from block in db.DeliveryBlocks.AsNoTracking()
            join item in db.DeliveryItems.AsNoTracking() on block.Id equals item.BlockId
            join response in db.DeliveryResponses.AsNoTracking() on item.Id equals response.DeliveryItemId
            join evaluation in db.ResponseEvaluations.AsNoTracking() on response.Id equals evaluation.ResponseId
            join question in db.QuestionContentVersions.AsNoTracking() on item.QuestionVersionId equals question.Id
            join label in db.QuestionDetailLabels.AsNoTracking() on question.QuestionId equals label.QuestionId
            where block.AssessmentAttemptId == attemptId && evaluation.IsCurrent && evaluation.State == "Published"
            select new
            {
                Source = EvidenceSources.Placement, Skill = (string?)null, Topic = (string?)null, Json = (string?)null,
                LabelKey = (string?)null, Label = (string?)label.Label, AreaId = (int?)question.SkillAreaId,
                IsCorrect = (bool?)(item.MaxPointsSnapshot > 0 && evaluation.EarnedPoints >= item.MaxPointsSnapshot),
                At = (DateTimeOffset?)null,
            };

        var parts = new[]
            {
                (Use: await db.HasLearningLedgerSchemaAsync(ct), Query: reviews),
                (Use: await db.HasSelfStudySchemaAsync(ct), Query: selfStudy),
                (Use: graded is not null && await db.HasCatalogAuthoringSchemaAsync(ct), Query: placement),
            }
            .Where(part => part.Use)
            .Select(part => part.Query())
            .ToList();
        if (parts.Count == 0) return new TopicAnswerRead([], []);
        var rows = await parts.Skip(1).Aggregate(parts[0], (all, next) => all.Concat(next)).ToListAsync(ct);

        var answers = rows.Where(r => r.Source == EvidenceSources.SelfStudy)
            .Select(r => new SelfStudyHistory.DetailAnswer(r.Skill!, r.LabelKey, r.Label, r.IsCorrect, r.At))
            .ToList();
        var results = new List<TopicResult>();
        foreach (var row in rows)
        {
            var result = row.Source switch
            {
                EvidenceSources.Workout or EvidenceSources.ClassExercise => Counts(row.Json) is { } counts && row.At is { } reviewedAt
                    ? new TopicResult(row.Source, row.Topic!, counts.Answered, counts.Correct, reviewedAt)
                    : null,
                EvidenceSources.SelfStudy => row.At is { } answeredAt
                    ? Result(EvidenceSources.SelfStudy, row.Skill, row.Label, row.IsCorrect == true, answeredAt)
                    : null,
                // A skill area that splits into two skills ("Grammar & Vocabulary") names no single skill to read its label under.
                _ => Result(EvidenceSources.Placement, row.AreaId is { } area ? skillOfArea.GetValueOrDefault(area) : null, row.Label,
                    row.IsCorrect == true, graded!.At),
            };
            if (result is not null) results.Add(result);
        }
        return new TopicAnswerRead(answers, results);
    }

    /// <summary>The single skill each skill area stands for; null for an area that splits into two ("Grammar &amp; Vocabulary").</summary>
    public static Dictionary<int, string?> SkillOfAreas(IEnumerable<(int Id, string Name)> areas) =>
        areas.ToDictionary(a => a.Id, a => CompanionSkills.FromSkillArea(a.Name) is [var only] ? only.Skill : null);

    /// <summary>The topics the evidence names, those that need review first, then by priority.</summary>
    internal static List<WeakTopic> Build(IEnumerable<AiRecordedMistakeItem?> mistakes, IEnumerable<TopicResult> results, DateTimeOffset now)
    {
        var open = mistakes.OfType<AiRecordedMistakeItem>()
            .Where(m => !MistakeMastery.IsMastered(m))
            .Select(m => (Topic: MistakeTopic.Of(m), Mistake: m))
            .ToList();
        var answers = results.Where(r => r.Answered > 0).ToList();
        var recent = now.AddDays(-RecentSpeakingDays);
        var rules = RecommendationPolicy.Default;

        return open.Select(o => o.Topic).Concat(answers.Select(r => r.Topic))
            .Distinct(StringComparer.Ordinal)
            .Select(LearningTopics.Find)
            .OfType<LearningTopic>()
            .Select(topic =>
            {
                var said = open.Where(o => o.Topic == topic.Code).Select(o => o.Mistake).ToList();
                var mine = answers.Where(r => r.Topic == topic.Code).ToList();

                var spoken = said.Sum(m => MistakeMastery.Priority(m, now));
                var wrong = mine.Sum(r => (r.Answered - r.Correct) * Weight(r.Source) * Decay(r.At, now));
                var recognised = mine.Where(r => r.Source == EvidenceSources.SelfStudy).Sum(r => r.Correct * Weight(r.Source) * Decay(r.At, now));

                var weak = new WeakTopic(
                    topic,
                    said.Count == 0
                        ? TopicSpeaking.None
                        : new TopicSpeaking(said.Sum(Times), said.Sum(m => TimesSince(m, recent)),
                            said.Max(MistakeMastery.LastSeen)),
                    Answers(mine, EvidenceSources.SelfStudy),
                    Answers(mine, EvidenceSources.Placement),
                    Answers(mine, EvidenceSources.Workout),
                    Answers(mine, EvidenceSources.ClassExercise),
                    NeedsReview: false,
                    Priority: Math.Max(spoken * SpeakingFloor, spoken + wrong - recognised));
                return weak with
                {
                    NeedsReview = weak.Speaking.RecentTimes >= MinRecentTimes ||
                                  weak.Answered >= rules.MinDetailAnswers && (decimal)weak.Correct / weak.Answered < rules.WeakDetailRatio,
                };
            })
            .OrderByDescending(t => t.NeedsReview)
            .ThenByDescending(t => t.Priority)
            .ThenBy(t => t.Topic.Code, StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>The newest graded placement test, whose labelled answers <see cref="AnswersAsync"/> reads.</summary>
    public sealed record GradedPlacement(long AttemptId, DateTimeOffset At);

    private static Task<GradedPlacement?> LatestPlacementAsync(IApplicationDbContext db, long studentId, CancellationToken ct) =>
        (from estimate in db.ResultEstimates.AsNoTracking()
         join attempt in db.AssessmentAttempts.AsNoTracking() on estimate.AttemptId equals attempt.Id
         where attempt.StudentId == studentId && estimate.IsCurrent && attempt.Status == AttemptStatus.Graded &&
               AdaptivePlacementPolicy.SupportedAlgorithms.Contains(estimate.MethodVersion)
         orderby estimate.CreatedAt descending, estimate.Id descending
         select new GradedPlacement(estimate.AttemptId, estimate.CreatedAt))
        .FirstOrDefaultAsync(ct);

    private static TopicResult? Result(string source, string? skill, string? label, bool correct, DateTimeOffset at) =>
        LearningTopics.Of(skill, label) is { } topic ? new TopicResult(source, topic, 1, correct ? 1 : 0, at) : null;

    private static TopicAnswers Answers(IReadOnlyCollection<TopicResult> results, string source)
    {
        var mine = results.Where(r => r.Source == source).ToList();
        return mine.Count == 0 ? TopicAnswers.None : new(mine.Sum(r => r.Answered), mine.Sum(r => r.Correct), mine.Max(r => r.At));
    }

    private static int Times(AiRecordedMistakeItem mistake) => Math.Max(1, mistake.OccurrenceCount);

    private static int TimesSince(AiRecordedMistakeItem mistake, DateTimeOffset since) =>
        mistake.SeenAt is { Count: > 0 } seen
            ? seen.Count(at => at >= since)
            : MistakeMastery.LastSeen(mistake) >= since ? Times(mistake) : 0;

    /// <summary>The source's weight in the ledger: what one answer from it is worth.</summary>
    private static double Weight(string source) =>
        (double)(CompanionEvidencePolicy.Default.WeightFor(
            source, source == EvidenceSources.Placement ? EvidenceFinality.Final : EvidenceFinality.Provisional) ?? 0m);

    private static double Decay(DateTimeOffset at, DateTimeOffset now) =>
        Math.Pow(0.5, Math.Max(0, (now - at).TotalDays) / CompanionEvidencePolicy.Default.HalfLifeDays);

    /// <summary>The answers a review's topic row holds (<c>{"answered":n,"correct":m}</c>); null when they cannot be read.</summary>
    private static (int Answered, int Correct)? Counts(string? detailJson)
    {
        try
        {
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(detailJson) ? "{}" : detailJson);
            var root = doc.RootElement;
            return root.ValueKind == JsonValueKind.Object &&
                   root.TryGetProperty("answered", out var a) && a.TryGetInt32(out var answered) &&
                   root.TryGetProperty("correct", out var c) && c.TryGetInt32(out var correct) &&
                   answered > 0 && correct >= 0 && correct <= answered
                ? (answered, correct)
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
