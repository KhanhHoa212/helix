using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessionDetail;

public sealed record GetStudentAiPracticeSessionDetailQuery(long SessionId)
    : IRequest<StudentAiPracticeSessionDetailDto>;

public sealed class GetStudentAiPracticeSessionDetailQueryValidator : AbstractValidator<GetStudentAiPracticeSessionDetailQuery>
{
    public GetStudentAiPracticeSessionDetailQueryValidator()
    {
        RuleFor(x => x.SessionId).GreaterThan(0);
    }
}

public sealed class GetStudentAiPracticeSessionDetailQueryHandler
    : IRequestHandler<GetStudentAiPracticeSessionDetailQuery, StudentAiPracticeSessionDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public GetStudentAiPracticeSessionDetailQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<StudentAiPracticeSessionDetailDto> Handle(
        GetStudentAiPracticeSessionDetailQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var session = await _context.AiPracticeSessions
            .AsNoTracking()
            .Include(s => s.Turns.OrderBy(t => t.CreatedAt))
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("AI practice session not found.");

        AiSessionSummaryDto? summaryDto = null;
        if (!string.IsNullOrWhiteSpace(session.SummaryFeedbackJson))
        {
            try
            {
                var summaryResult = JsonSerializer.Deserialize<GeminiSessionSummaryResult>(
                    session.SummaryFeedbackJson,
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true });

                if (summaryResult is not null)
                {
                    var mappedMistakes = summaryResult.ExtractedMistakes.Select(m => new AiRecordedMistakeItem
                    {
                        SessionId = session.Id,
                        MistakeType = m.MistakeType,
                        OriginalExcerpt = m.OriginalExcerpt,
                        CorrectedExcerpt = m.CorrectedExcerpt,
                        Explanation = m.Explanation,
                        GrammarRuleTag = m.GrammarRuleTag,
                        MasteryStatus = "New",
                        CreatedAt = session.CompletedAt ?? session.CreatedAt
                    }).ToList();

                    summaryDto = new AiSessionSummaryDto(
                        SessionId: session.Id,
                        IsAbandoned: string.Equals(session.Status, "Abandoned", StringComparison.OrdinalIgnoreCase),
                        OverallScore: summaryResult.OverallScore,
                        FluencyScore: summaryResult.FluencyScore,
                        AccuracyScore: summaryResult.AccuracyScore,
                        EncouragingFeedback: summaryResult.EncouragingFeedback,
                        NewMistakes: mappedMistakes,
                        AllUnmasteredMistakes: mappedMistakes);
                }
            }
            catch
            {
                // Fallback gracefully if summary JSON is not deserializable
            }
        }

        var turnDtos = new List<AiConversationTurnDto>(session.Turns.Count);
        foreach (var t in session.Turns)
        {
            AiTurnFeedbackDto? feedback = null;
            if (!string.IsNullOrWhiteSpace(t.FeedbackJson))
            {
                try
                {
                    feedback = JsonSerializer.Deserialize<AiTurnFeedbackDto>(
                        t.FeedbackJson,
                        new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                }
                catch { }
            }

            IReadOnlyList<string>? suggestedReplies = null;
            if (!string.IsNullOrWhiteSpace(t.SuggestedRepliesJson))
            {
                try
                {
                    suggestedReplies = JsonSerializer.Deserialize<List<string>>(
                        t.SuggestedRepliesJson,
                        new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                }
                catch { }
            }

            string? presignedAudioUrl = null;
            if (!string.IsNullOrWhiteSpace(t.AudioStorageKey))
            {
                try
                {
                    presignedAudioUrl = await _storage.GetPresignedUrlAsync(
                        t.AudioStorageKey,
                        TimeSpan.FromMinutes(15),
                        cancellationToken);
                }
                catch
                {
                    // Fallback to null if storage key expired or storage call fails
                }
            }

            turnDtos.Add(new AiConversationTurnDto(
                Id: t.Id.ToString(),
                Role: t.Role,
                Content: t.Content,
                CreatedAt: t.CreatedAt,
                AudioUrl: presignedAudioUrl,
                Feedback: feedback,
                SuggestedReplies: suggestedReplies));
        }

        return new StudentAiPracticeSessionDetailDto(
            Id: session.Id,
            ScenarioId: session.ScenarioId,
            ScenarioTitle: session.ScenarioTitle,
            AiRole: session.AiRole,
            CefrLevel: session.CefrLevel,
            TargetSkillName: session.TargetSkillName,
            Status: session.Status,
            OverallScore: session.OverallScore,
            CreatedAt: session.CreatedAt,
            CompletedAt: session.CompletedAt,
            Turns: turnDtos,
            Summary: summaryDto);
    }
}
