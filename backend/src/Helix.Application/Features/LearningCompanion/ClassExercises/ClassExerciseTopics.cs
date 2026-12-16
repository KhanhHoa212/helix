using System.Text;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.ClassExercises;

/// <summary>One item of the tagger's answer: a question id and the code chosen for it.</summary>
public sealed record ExerciseTopicReplyItem(string? Id, string? Topic);

/// <summary>The tagger's answer: one item per question.</summary>
public sealed record ExerciseTopicReply(IReadOnlyList<ExerciseTopicReplyItem>? Items);

/// <summary>
/// The rules of class-exercise topics (learning-profile plan, slice 4.3, decided 2026-12-13): an exercise published from now on is tagged
/// automatically, one AI call per exercise, and only the questions the server grades count; exercises published before stay untagged. The
/// prompt and the check of the answer live here, so they are tested without the network.
/// </summary>
public static class ClassExerciseTopics
{
    /// <summary>
    /// Exercises last changed (published, rescheduled, edited) before this are not tagged: the user decided on 13 Dec 2026 that old
    /// exercises stay as they are. The start of that day in Vietnam (00:00 UTC+7), written in UTC: PostgreSQL takes only UTC instants.
    /// </summary>
    public static readonly DateTimeOffset TaggingSince = new(2026, 12, 12, 17, 0, 0, TimeSpan.Zero);

    /// <summary>Questions sent in one call; a longer exercise takes several.</summary>
    public const int MaxQuestionsPerCall = 60;

    /// <summary>The answer Gemini gives for a question that practises none of the topics.</summary>
    public const string NoTopic = "none";

    private const int MaxTextLength = 500;
    private const int MaxAnswers = 4;

    /// <summary>The specific grammar, vocabulary and reading topics: an "other" topic says nothing a student can practise.</summary>
    public static IReadOnlyList<LearningTopic> Taggable { get; } = LearningTopics.All
        .Where(t => (t.Skill is CompanionSkills.Grammar or CompanionSkills.Vocabulary or CompanionSkills.Reading) && LearningTopics.IsSpecific(t.Code))
        .ToList();

    private static readonly HashSet<string> TaggableCodes = Taggable.Select(t => t.Code).ToHashSet(StringComparer.Ordinal);

    /// <summary>Whether the code is one of <see cref="Taggable"/>.</summary>
    public static bool IsTaggable(string? code) => code is not null && TaggableCodes.Contains(code);

    /// <summary>Every value the answer schema allows: the taggable codes and <see cref="NoTopic"/>.</summary>
    public static IReadOnlyList<string> AnswerCodes { get; } = [.. Taggable.Select(t => t.Code), NoTopic];

    /// <summary>Whether the server grades the question itself (<c>ExerciseRules.EvaluateDetailed</c>): a mentor grades essays and fill-ins.</summary>
    public static bool IsServerGraded(string? kind) => kind is not ("Essay" or "FillBlank");

    /// <summary>The question as the tagger sees it: texts cut to a sensible length, accepted options in words.</summary>
    public static ExerciseTopicQuestion ForTagger(ExerciseQuestionDto question)
    {
        var options = question.Options ?? [];
        var textOf = options.ToDictionary(o => o.Id, o => o.Text, StringComparer.Ordinal);
        var answers = (question.AcceptedAnswers ?? [])
            .Select(a => textOf.TryGetValue(a, out var text) ? text : a)
            .Where(a => !string.IsNullOrWhiteSpace(a))
            .Take(MaxAnswers)
            .Select(Cut)
            .ToList();
        return new ExerciseTopicQuestion(
            question.Id,
            question.Kind,
            Cut(question.Prompt),
            string.IsNullOrWhiteSpace(question.Context) ? null : Cut(question.Context),
            options.Select(o => Cut(o.Text)).ToList(),
            answers);
    }

    /// <summary>The prompt: the topic list, then each question with its id.</summary>
    public static string Prompt(IReadOnlyList<ExerciseTopicQuestion> questions)
    {
        var text = new StringBuilder();
        text.AppendLine("You label the questions of an English exercise for students (CEFR Pre-A1 to B2).");
        text.AppendLine("For each question, choose the ONE topic below that the question mainly tests: the grammar point, the vocabulary area, or the reading skill needed to choose the right answer.");
        text.AppendLine($"Answer \"{NoTopic}\" when the question tests none of them, or when you cannot tell.");
        text.AppendLine("Use only the codes listed. Give exactly one item for every question id.");
        text.AppendLine();
        text.AppendLine("Topics (code: name):");
        foreach (var topic in Taggable) text.AppendLine($"- {topic.Code}: {topic.NameEn} ({topic.Skill})");
        text.AppendLine();
        text.AppendLine("Questions:");
        foreach (var question in questions)
        {
            text.AppendLine($"[id {question.Id}] ({question.Kind}) {question.Prompt}");
            if (question.Context is not null) text.AppendLine($"  Context: {question.Context}");
            if (question.Options.Count > 0) text.AppendLine($"  Options: {string.Join(" | ", question.Options)}");
            if (question.Answers.Count > 0) text.AppendLine($"  Correct: {string.Join(" | ", question.Answers)}");
        }
        return text.ToString();
    }

    /// <summary>
    /// Every question sent, with the topic the answer gave it: a code that is not taggable, <see cref="NoTopic"/>, an id never sent, a
    /// question left out or named twice all leave the question without a topic, rather than failing the whole exercise.
    /// </summary>
    public static IReadOnlyDictionary<string, string?> Read(ExerciseTopicReply? reply, IReadOnlyList<ExerciseTopicQuestion> questions)
    {
        var topics = questions.ToDictionary(q => q.Id, _ => (string?)null, StringComparer.Ordinal);
        var named = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var item in reply?.Items ?? [])
        {
            if (item.Id is null || !topics.ContainsKey(item.Id)) continue;
            named[item.Id] = named.GetValueOrDefault(item.Id) + 1;
            var code = item.Topic?.Trim().ToLowerInvariant();
            topics[item.Id] = IsTaggable(code) ? code : null;
        }
        foreach (var (id, times) in named)
            if (times > 1) topics[id] = null;
        return topics;
    }

    /// <summary>
    /// Published exercises (an approved draft of an assignment that is no longer a draft) changed since <paramref name="since"/> whose
    /// questions have not been checked since the exercise last changed: never tagged, or edited after it was tagged. Oldest first.
    /// </summary>
    public static Task<List<long>> PendingAsync(IApplicationDbContext db, DateTimeOffset since, int take, CancellationToken ct) =>
        db.AssignmentExercises.AsNoTracking()
            .Where(e => e.Status == "approved" && e.DraftJson != null &&
                        e.Assignment.Status != AssignmentStatus.Draft && e.Assignment.UpdatedAt >= since)
            .Where(e => !db.ExerciseQuestionTopics.Any(t => t.AssignmentId == e.AssignmentId) ||
                        db.ExerciseQuestionTopics.Where(t => t.AssignmentId == e.AssignmentId)
                            .Max(t => (DateTimeOffset?)t.CheckedAt) < e.UpdatedAt)
            .OrderBy(e => e.Assignment.UpdatedAt)
            .ThenBy(e => e.AssignmentId)
            .Select(e => e.AssignmentId)
            .Take(take)
            .ToListAsync(ct);

    private static string Cut(string? text)
    {
        var value = (text ?? string.Empty).Trim();
        return value.Length <= MaxTextLength ? value : value[..MaxTextLength] + "…";
    }
}
