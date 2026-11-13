using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiFeedback.Commands.GenerateExerciseFeedback;

public class GenerateExerciseFeedbackCommandHandler : IRequestHandler<GenerateExerciseFeedbackCommand, GenerateFeedbackResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAiPersonalizationService _aiService;
    private readonly ILogger<GenerateExerciseFeedbackCommandHandler> _logger;

    private static readonly ConcurrentDictionary<long, SemaphoreSlim> AssignmentLocks = new();
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };

    public GenerateExerciseFeedbackCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAiPersonalizationService aiService,
        ILogger<GenerateExerciseFeedbackCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _aiService = aiService;
        _logger = logger;
    }

    public async Task<GenerateFeedbackResultDto> Handle(
        GenerateExerciseFeedbackCommand request,
        CancellationToken cancellationToken)
    {
        var semaphore = AssignmentLocks.GetOrAdd(request.AssignmentId, _ => new SemaphoreSlim(1, 1));
        if (!await semaphore.WaitAsync(0, cancellationToken))
        {
            throw new ConflictException("Quá trình sinh AI feedback cho bài tập này đang được xử lý. Vui lòng chờ trong giây lát.");
        }

        try
        {
            return await HandleCoreAsync(request, cancellationToken);
        }
        finally
        {
            semaphore.Release();
            if (semaphore.CurrentCount > 0)
            {
                AssignmentLocks.TryRemove(request.AssignmentId, out _);
            }
        }
    }

    private async Task<GenerateFeedbackResultDto> HandleCoreAsync(
        GenerateExerciseFeedbackCommand request,
        CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(_context, _currentUser, request.AssignmentId, false, cancellationToken);
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        if (!ExerciseFeedbackPolicy.CanGenerateFeedbackForExercise(assignment.Exercise))
        {
            throw new ConflictException("Chỉ có thể sinh AI feedback khi bài tập đã sẵn sàng để chỉnh sửa hoặc đã duyệt.");
        }

        var draft = ExerciseJson.Draft(assignment.Exercise!.DraftJson);
        var allQuestions = draft.Questions;
        if (allQuestions.Count == 0)
        {
            throw new ConflictException("Bài tập chưa có câu hỏi nào để sinh AI feedback.");
        }

        IReadOnlyList<ExerciseQuestionDto> targetQuestions;
        if (request.QuestionIds is { Count: > 0 })
        {
            var requestedSet = request.QuestionIds.ToHashSet(StringComparer.Ordinal);
            var unknownIds = requestedSet.Except(allQuestions.Select(q => q.Id)).ToList();
            if (unknownIds.Count > 0)
            {
                throw new Common.Exceptions.ValidationException("QuestionIds", $"Unknown question IDs: {string.Join(", ", unknownIds)}");
            }
            targetQuestions = allQuestions.Where(q => requestedSet.Contains(q.Id)).ToList();
        }
        else
        {
            if (allQuestions.Count > ExerciseFeedbackPolicy.MaxBatchSize)
            {
                throw new ConflictException($"Bài tập có hơn {ExerciseFeedbackPolicy.MaxBatchSize} câu hỏi. Vui lòng chỉ định danh sách tối đa {ExerciseFeedbackPolicy.MaxBatchSize} câu hỏi cần sinh feedback.");
            }
            targetQuestions = allQuestions;
        }

        var skillArea = await _context.SkillAreas.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == assignment.SkillAreaId, cancellationToken);
        var skillAreaName = skillArea?.Name ?? "General English";

        var existingFeedbacks = await _context.ExerciseQuestionFeedbacks
            .Where(f => f.AssignmentId == assignment.Id)
            .ToListAsync(cancellationToken);
        var feedbackMap = existingFeedbacks.ToDictionary(f => f.QuestionId, StringComparer.Ordinal);

        var feedbackIds = existingFeedbacks.Select(f => f.Id).ToList();
        var maxVersionMap = feedbackIds.Count > 0
            ? await _context.ExerciseQuestionFeedbackVersions
                .Where(v => feedbackIds.Contains(v.FeedbackId))
                .GroupBy(v => v.FeedbackId)
                .Select(g => new { FeedbackId = g.Key, MaxVersion = g.Max(v => (short?)v.VersionNumber) })
                .ToDictionaryAsync(x => x.FeedbackId, x => x.MaxVersion ?? (short)0, cancellationToken)
            : new Dictionary<long, short>();

        var skippedList = new List<string>();
        var questionsToProcess = new List<(ExerciseQuestionDto Question, string Hash, ExerciseQuestionFeedback? Existing)>();

        foreach (var q in targetQuestions)
        {
            var hash = QuestionHasher.ComputeHash(q);
            if (feedbackMap.TryGetValue(q.Id, out var existing) &&
                existing.Status == QuestionFeedbackStatus.Approved &&
                existing.QuestionHash == hash)
            {
                skippedList.Add(q.Id);
                continue;
            }

            questionsToProcess.Add((q, hash, existing));
        }

        // Bounded concurrency processing (F-02: true parallelism using Task.WhenAll)
        using var semaphore = new SemaphoreSlim(ExerciseFeedbackPolicy.MaxConcurrency);
        using var timeoutCts = new CancellationTokenSource(TimeSpan.FromSeconds(ExerciseFeedbackPolicy.RequestTimeoutSeconds));
        using var linkedCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeoutCts.Token);
        var effectiveToken = linkedCts.Token;

        var aiTasks = questionsToProcess.Select(async item =>
        {
            var acquired = false;
            try
            {
                await semaphore.WaitAsync(effectiveToken);
                acquired = true;

                var explanationResult = await _aiService.GenerateQuestionExplanationAsync(
                    item.Question.Kind,
                    item.Question.Prompt,
                    item.Question.Context,
                    item.Question.Options,
                    item.Question.AcceptedAnswers,
                    skillAreaName,
                    assignment.Instructions,
                    effectiveToken);

                return (item, Explanation: explanationResult, Error: (Exception?)null);
            }
            catch (OperationCanceledException) when (timeoutCts.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
            {
                // F-18: Batch timeout reached (either while waiting for semaphore or during Gemini call).
                // Capture as TimeoutException to allow Task.WhenAll to complete and persist succeeded items.
                return (item, Explanation: (QuestionExplanationDto?)null, Error: (Exception)new TimeoutException("AI generation timed out."));
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                return (item, Explanation: (QuestionExplanationDto?)null, Error: ex);
            }
            finally
            {
                if (acquired)
                {
                    semaphore.Release();
                }
            }
        }).ToList();

        var aiResults = await Task.WhenAll(aiTasks);

        var generatedList = new List<string>();
        var failedList = new List<string>();
        var failureReasons = new Dictionary<string, string>();

        foreach (var (item, explanation, error) in aiResults)
        {
            if (error != null || explanation == null)
            {
                _logger.LogError(error, "Failed to generate AI feedback for question {QuestionId} in assignment {AssignmentId}",
                    item.Question.Id, assignment.Id);
                failedList.Add(item.Question.Id);
                failureReasons[item.Question.Id] = error switch
                {
                    TimeoutException => "AI generation timed out.",
                    ConflictException conflict => conflict.Message,
                    _ => "AI generation temporarily unavailable."
                };
                continue;
            }

            var aiJson = JsonSerializer.Serialize(explanation, JsonOpts);

            if (item.Existing != null)
            {
                item.Existing.QuestionHash = item.Hash;
                item.Existing.AiContentJson = aiJson;
                item.Existing.MentorContentJson = null; // F-03: clear old mentor content on fresh AI generation
                item.Existing.Status = QuestionFeedbackStatus.Pending;
                item.Existing.Source = "ai";
                item.Existing.AiModel = _aiService.EffectiveFeedbackModel;
                item.Existing.GenerationAttempt++;
                item.Existing.ApprovedBy = null; // F-03: reset approval metadata
                item.Existing.ApprovedAt = null;
                item.Existing.RejectionReason = null; // F-03: reset rejection metadata
                item.Existing.UpdatedAt = DateTimeOffset.UtcNow;

                var currentMax = maxVersionMap.GetValueOrDefault(item.Existing.Id, (short)0);
                var nextVersionNumber = (short)(currentMax + 1);
                maxVersionMap[item.Existing.Id] = nextVersionNumber;
                var version = new ExerciseQuestionFeedbackVersion
                {
                    FeedbackId = item.Existing.Id,
                    Feedback = item.Existing,
                    VersionNumber = nextVersionNumber,
                    ContentJson = aiJson,
                    StatusSnapshot = "pending",
                    SourceSnapshot = "ai",
                    ChangedBy = actor.Id,
                    ChangeType = FeedbackChangeType.AiGenerated,
                    CreatedAt = DateTimeOffset.UtcNow
                };
                _context.ExerciseQuestionFeedbackVersions.Add(version);
            }
            else
            {
                var newFeedback = new ExerciseQuestionFeedback
                {
                    AssignmentId = assignment.Id,
                    QuestionId = item.Question.Id,
                    QuestionHash = item.Hash,
                    AiContentJson = aiJson,
                    MentorContentJson = null,
                    Status = QuestionFeedbackStatus.Pending,
                    Source = "ai",
                    AiModel = _aiService.EffectiveFeedbackModel,
                    GenerationAttempt = 1,
                    ApprovedBy = null,
                    ApprovedAt = null,
                    RejectionReason = null,
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow
                };
                _context.ExerciseQuestionFeedbacks.Add(newFeedback);

                var version = new ExerciseQuestionFeedbackVersion
                {
                    Feedback = newFeedback,
                    VersionNumber = 1,
                    ContentJson = aiJson,
                    StatusSnapshot = "pending",
                    SourceSnapshot = "ai",
                    ChangedBy = actor.Id,
                    ChangeType = FeedbackChangeType.AiGenerated,
                    CreatedAt = DateTimeOffset.UtcNow
                };
                _context.ExerciseQuestionFeedbackVersions.Add(version);
            }

            generatedList.Add(item.Question.Id);
        }

        if (generatedList.Count > 0)
        {
            try
            {
                await ExerciseAccess.SaveAsync(_context, cancellationToken);
            }
            catch (DbUpdateException ex)
            {
                _logger.LogWarning(ex,
                    "Concurrent AI feedback insertion detected for assignment {AssignmentId}. Existing feedbacks were saved by another instance.",
                    assignment.Id);
                throw new ConflictException(
                    "Một phiên sinh AI feedback khác cho bài tập này vừa hoàn tất. Vui lòng tải lại trang để xem kết quả mới nhất.",
                    ex);
            }
        }

        return new GenerateFeedbackResultDto(
            QuestionsGenerated: generatedList.Count,
            QuestionsSkipped: skippedList.Count,
            GeneratedQuestionIds: generatedList,
            SkippedQuestionIds: skippedList,
            FailedQuestionIds: failedList,
            FailureReasons: failureReasons.Count > 0 ? failureReasons : null
        );
    }
}
