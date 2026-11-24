using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiFeedback.Commands.RegenerateQuestionFeedback;

public class RegenerateQuestionFeedbackCommandHandler
    : IRequestHandler<RegenerateQuestionFeedbackCommand, FeedbackItemDto>
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAiFeedbackService _aiService;
    private readonly ILogger<RegenerateQuestionFeedbackCommandHandler> _logger;

    public RegenerateQuestionFeedbackCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAiFeedbackService aiService,
        ILogger<RegenerateQuestionFeedbackCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _aiService = aiService;
        _logger = logger;
    }

    public async Task<FeedbackItemDto> Handle(
        RegenerateQuestionFeedbackCommand request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await ExerciseAccess.MentorAsync(_context, _currentUser, request.AssignmentId, false, cancellationToken);

        if (!ExerciseFeedbackPolicy.CanGenerateFeedbackForExercise(assignment.Exercise))
        {
            throw new ConflictException("Chỉ có thể sinh lại AI feedback khi bài tập đã sẵn sàng để chỉnh sửa hoặc đã duyệt.");
        }

        var feedback = await _context.ExerciseQuestionFeedbacks
            .Include(f => f.Approver)
            .SingleOrDefaultAsync(
                f => f.AssignmentId == request.AssignmentId && f.QuestionId == request.QuestionId,
                cancellationToken);

        if (feedback == null)
        {
            throw new NotFoundException(nameof(ExerciseQuestionFeedback), $"{request.AssignmentId}/{request.QuestionId}");
        }

        if (feedback.Status == QuestionFeedbackStatus.Approved && !request.Force)
        {
            throw new ConflictException("Feedback đã được duyệt. Sử dụng cờ force để sinh lại.");
        }

        var draft = ExerciseJson.Draft(assignment.Exercise!.DraftJson);
        var question = draft.Questions.FirstOrDefault(q => q.Id == request.QuestionId);
        if (question == null)
        {
            throw new NotFoundException("ExerciseQuestion", request.QuestionId);
        }

        var skillArea = await _context.SkillAreas.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == assignment.SkillAreaId, cancellationToken);
        var skillAreaName = skillArea?.Name ?? "General English";

        _logger.LogInformation("Regenerating AI feedback for question {QuestionId} in assignment {AssignmentId}",
            request.QuestionId, request.AssignmentId);

        var explanation = await _aiService.GenerateQuestionExplanationAsync(
            question.Kind,
            question.Prompt,
            question.Context,
            question.Options,
            question.AcceptedAnswers,
            skillAreaName,
            assignment.Instructions,
            AiFeedbackLanguages.Normalize(draft.AiFeedbackLanguage),
            cancellationToken);

        var aiContentJson = JsonSerializer.Serialize(explanation, JsonOptions);
        var newHash = QuestionHasher.ComputeHash(question);

        feedback.AiContentJson = aiContentJson;
        feedback.MentorContentJson = null; // F-03: clear old mentor content on fresh AI regeneration
        feedback.QuestionHash = newHash;
        feedback.Status = QuestionFeedbackStatus.Pending;
        feedback.Source = "ai";
        feedback.AiModel = _aiService.EffectiveFeedbackModel;
        feedback.GenerationAttempt++;
        feedback.ApprovedBy = null; // F-03: reset approval metadata
        feedback.ApprovedAt = null;
        feedback.RejectionReason = null; // F-03: reset rejection metadata

        var maxVersion = await _context.ExerciseQuestionFeedbackVersions
            .Where(v => v.FeedbackId == feedback.Id)
            .MaxAsync(v => (short?)v.VersionNumber, cancellationToken) ?? 0;
        var nextVersion = (short)(maxVersion + 1);
        var version = new ExerciseQuestionFeedbackVersion
        {
            FeedbackId = feedback.Id,
            VersionNumber = nextVersion,
            ContentJson = aiContentJson,
            StatusSnapshot = QuestionFeedbackStatus.Pending.ToString().ToLowerInvariant(),
            SourceSnapshot = "ai",
            ChangedBy = actor.Id,
            ChangeType = FeedbackChangeType.Regenerated,
            ChangeNote = "AI feedback regenerated",
            CreatedAt = DateTimeOffset.UtcNow
        };

        _context.ExerciseQuestionFeedbackVersions.Add(version);
        await ExerciseAccess.SaveAsync(_context, cancellationToken);

        return new FeedbackItemDto(
            QuestionId: feedback.QuestionId,
            Status: feedback.Status,
            Source: feedback.Source,
            ActiveContentJson: feedback.AiContentJson,
            AiModel: feedback.AiModel,
            GenerationAttempt: feedback.GenerationAttempt,
            ApprovedBy: null,
            ApprovedByName: null,
            ApprovedAt: null,
            RejectionReason: null,
            VersionCount: nextVersion,
            CreatedAt: feedback.CreatedAt,
            UpdatedAt: feedback.UpdatedAt
        );
    }
}
