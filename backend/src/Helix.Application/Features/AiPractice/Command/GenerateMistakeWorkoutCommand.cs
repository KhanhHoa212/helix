using System.Text.Json;
using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.GenerateMistakeWorkout;

/// <summary>
/// Questions that review the student's own recorded mistakes. With none left to review, the set is empty. The set comes with its
/// answer key as a protected token (<see cref="IWorkoutAnswerKeyProtector"/>), and the questions come without their answers and
/// explanations: the server checks each answer when it is given and grades the set when it comes back (slice 3.2).
/// </summary>
/// <param name="Topic">A topic (<see cref="LearningCompanion.LearningTopics"/>) whose mistakes come first, when a "review this topic"
/// recommendation opened the review.</param>
public sealed record GenerateMistakeWorkoutCommand(
    string Mode = "adaptive_mix",
    long? FromSessionId = null,
    string? Topic = null
) : IRequest<AiMistakeWorkoutDto>;

public sealed class GenerateMistakeWorkoutCommandValidator : AbstractValidator<GenerateMistakeWorkoutCommand>
{
    public GenerateMistakeWorkoutCommandValidator() => RuleFor(x => x.Topic).MaximumLength(64);
}

public sealed class GenerateMistakeWorkoutCommandHandler
    : IRequestHandler<GenerateMistakeWorkoutCommand, AiMistakeWorkoutDto>
{
    private static readonly AiMistakeWorkoutDto Empty = new([], null);

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IPracticeQuestionGenerator _aiService;
    private readonly ISender _sender;
    private readonly IWorkoutAnswerKeyProtector _keys;

    public GenerateMistakeWorkoutCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IPracticeQuestionGenerator aiService,
        ISender sender,
        IWorkoutAnswerKeyProtector keys)
    {
        _context = context;
        _currentUser = currentUser;
        _aiService = aiService;
        _sender = sender;
        _keys = keys;
    }

    public async Task<AiMistakeWorkoutDto> Handle(
        GenerateMistakeWorkoutCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var memory = await _context.StudentAiMemories
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

        var learningPayload = memory is not null && !string.IsNullOrWhiteSpace(memory.LearningMemoryJson)
            ? JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            : new LearningMemoryPayload();

        var recordedMistakes = learningPayload?.RecordedMistakes ?? [];

        // 1. Filter mistakes: prioritize unmastered mistakes. Weak sounds stay out: a multiple-choice text question cannot
        //    practise one, the spoken "Fix it" drill does.
        var unmastered = recordedMistakes.Where(MistakeMastery.NeedsWrittenReview).ToList();

        // A review of one call starts with that call's mistakes: those filed under it, and those of the topics its report found, which
        // a later call may have filed again under itself (the memory keeps one mistake per topic, see SessionMistakes).
        if (request.FromSessionId is > 0 and var fromSession)
        {
            var ofCall = await MistakesOfCallAsync(fromSession, studentId, recordedMistakes, cancellationToken);
            unmastered = unmastered
                .OrderByDescending(m => m.SessionId == fromSession || ofCall.Contains(m.Id))
                .ToList();
        }

        // A review opened for one topic starts with that topic's mistakes (a stable sort keeps the order above inside each group).
        if (!string.IsNullOrWhiteSpace(request.Topic))
            unmastered = unmastered.OrderByDescending(m => MistakeTopic.Of(m) == request.Topic).ToList();

        var targetMistakes = unmastered.Take(10).ToList();

        // A review is only about recorded mistakes: with none, the set is empty rather than a quiz about something else.
        if (targetMistakes.Count == 0) return Empty;

        // 2. Call AI service to generate personalized questions. The prompt only needs the student's level per skill: the skill state in the
        //    memory row already holds it, so the whole AI context (several more reads, about a second before the AI is even asked) is read
        //    only for a student who has no skill state yet.
        var studentContext = GetStudentAiContextQueryHandler.SkillLevelsOf(memory?.SkillMasteryJson) is { } skillLevels
            ? new StudentAiContextSummaryDto(StudentLevelWording.DefaultCefr, nameof(Domain.Enums.CourseLevel.Beginner), [], [], null, null, [],
                null, SkillLevels: skillLevels)
            : await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        var questions = await _aiService.GenerateMistakeWorkoutAsync(
            studentContext,
            request.Mode ?? "adaptive_mix",
            targetMistakes,
            cancellationToken);

        if (questions is null || questions.Count == 0) return Empty;

        // 3. Ensure SourceSessionCreatedAt is populated if mistakeId matches a recorded mistake
        var questionsWithMeta = questions.Select(q =>
        {
            if (string.IsNullOrWhiteSpace(q.MistakeId)) return q;

            var match = recordedMistakes.FirstOrDefault(m => string.Equals(m.Id, q.MistakeId, StringComparison.OrdinalIgnoreCase));
            if (match is not null)
            {
                return q with
                {
                    GrammarRuleTag = string.IsNullOrWhiteSpace(q.GrammarRuleTag) ? match.GrammarRuleTag : q.GrammarRuleTag,
                    SourceSessionCreatedAt = match.CreatedAt
                };
            }
            return q;
        }).ToList();

        var key = new WorkoutAnswerKey(
            Guid.NewGuid().ToString("N"),
            studentId,
            questionsWithMeta.Select(q => new WorkoutAnswerKeyItem(q.Id, q.MistakeId, q.AcceptedAnswers, Explanation(q.Explanation))).ToList());
        var questionsForBrowser = questionsWithMeta
            .Select(q => new AiReviewQuestionDto(q.Id, q.SkillAreaName, q.Type, q.Prompt, q.Options, q.MistakeId, q.GrammarRuleTag,
                q.SourceSessionCreatedAt))
            .ToList();
        return new AiMistakeWorkoutDto(questionsForBrowser, _keys.Protect(key), TopicFirst(request.Topic, targetMistakes));
    }

    private static string? Explanation(string? text)
    {
        var trimmed = text?.Trim();
        if (string.IsNullOrEmpty(trimmed)) return null;
        return trimmed.Length > WorkoutAnswers.MaxExplanationLength ? trimmed[..WorkoutAnswers.MaxExplanationLength] : trimmed;
    }

    /// <summary>The asked-for topic, named, when the set reviews some of its mistakes: the review screen says it comes first.</summary>
    private static ReviewTopicDto? TopicFirst(string? code, IReadOnlyList<AiRecordedMistakeItem> reviewed)
    {
        var topic = LearningCompanion.LearningTopics.Find(code?.Trim());
        return topic is not null && reviewed.Any(m => MistakeTopic.Of(m) == topic.Code)
            ? new ReviewTopicDto(topic.Code, topic.NameEn, topic.NameVi)
            : null;
    }

    /// <summary>
    /// The ids of the memory mistakes the call's report found (by topic), read from the call's stored report. Empty for a call that is not
    /// the student's, or has no report.
    /// </summary>
    private async Task<HashSet<string>> MistakesOfCallAsync(
        long sessionId, long studentId, IReadOnlyList<AiRecordedMistakeItem> memory, CancellationToken ct)
    {
        if (_context.AiPracticeSessions is not { } sessions) return [];
        var summaryJson = await sessions.AsNoTracking()
            .Where(s => s.Id == sessionId && s.StudentId == studentId)
            .Select(s => s.SummaryFeedbackJson)
            .FirstOrDefaultAsync(ct);
        var found = AiPracticeJson.Read<GeminiSessionSummaryResult>(summaryJson)?.ExtractedMistakes;
        return SessionMistakes.Of(sessionId, found, memory, DateTimeOffset.UnixEpoch)
            .Select(item => SessionMistakes.Parse(item.Id)?.MistakeId)
            .OfType<string>()
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
    }
}
