using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiFeedback.Queries.GetSubmissionAiFeedback;

public class GetSubmissionAiFeedbackQueryHandler
    : IRequestHandler<GetSubmissionAiFeedbackQuery, SubmissionAiFeedbackDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetSubmissionAiFeedbackQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<SubmissionAiFeedbackDto> Handle(
        GetSubmissionAiFeedbackQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var submission = await _context.Submissions.AsNoTracking()
            .Where(s => s.Id == request.SubmissionId)
            .Select(s => new
            {
                s.Id,
                s.StudentId,
                s.Status,
                MentorId = (long?)s.Assignment.Class.MentorId,
                s.Assignment.ShowScoreImmediately,
                s.Assignment.ShowFeedbackImmediately,
                AiFeedback = s.AiFeedback,
                CurrentGrade = s.Grades.Where(g => g.IsCurrent).Select(g => (decimal?)g.Score).SingleOrDefault()
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (submission == null)
        {
            throw new NotFoundException(nameof(Submission), request.SubmissionId);
        }

        var isOwner = actor.Role == UserRole.Student && actor.Id == submission.StudentId;
        var isAssignedMentor = actor.Role == UserRole.Mentor && actor.Id == submission.MentorId;
        var isAdmin = actor.Role == UserRole.Admin;

        if (!isOwner && !isAssignedMentor && !isAdmin)
        {
            throw new ForbiddenAccessException("You are not authorized to view this AI feedback.");
        }

        if (submission.AiFeedback == null)
        {
            throw new NotFoundException(nameof(SubmissionAiFeedback), request.SubmissionId);
        }

        var isReturned = submission.Status == SubmissionStatus.Returned;
        var isProvisional = !isReturned;
        var isPrivileged = isAssignedMentor || isAdmin;
        var scoreVisible = isPrivileged || submission.ShowScoreImmediately || isReturned;
        var feedbackVisible = isPrivileged || submission.ShowFeedbackImmediately || isReturned;

        return new SubmissionAiFeedbackDto(
            SubmissionId: submission.Id,
            GenerationStatus: submission.AiFeedback.GenerationStatus,
            SuggestedScore: scoreVisible ? submission.AiFeedback.SuggestedScore : null,
            OverallFeedback: feedbackVisible ? submission.AiFeedback.OverallFeedback : null,
            PerQuestionJson: feedbackVisible ? SanitizePerQuestionJson(submission.AiFeedback.PerQuestionJson, scoreVisible) : null,
            AiModel: submission.AiFeedback.AiModel,
            FailureReason: isPrivileged ? submission.AiFeedback.FailureReason : null,
            GeneratedAt: submission.AiFeedback.GeneratedAt,
            IsAiProvisional: isProvisional,
            MentorGrade: scoreVisible ? submission.CurrentGrade : null);
    }

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };

    private static string? SanitizePerQuestionJson(string? rawJson, bool scoreVisible)
    {
        if (string.IsNullOrWhiteSpace(rawJson) || scoreVisible)
        {
            return rawJson;
        }

        try
        {
            var items = JsonSerializer.Deserialize<List<EssayQuestionResultDto>>(rawJson, JsonOpts);
            if (items == null)
            {
                return null;
            }

            var sanitized = items.Select(item => item with { SuggestedPoints = null }).ToList();
            return JsonSerializer.Serialize(sanitized, JsonOpts);
        }
        catch (JsonException)
        {
            // Score visibility is a security boundary: never return an unfiltered payload
            // when its shape cannot be parsed and sanitized.
            return null;
        }
    }
}

