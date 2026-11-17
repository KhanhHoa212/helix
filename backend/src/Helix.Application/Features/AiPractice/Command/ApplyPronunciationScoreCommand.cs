using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.ApplyPronunciationScore;

/// <summary>
/// Internal command (sent by the background scoring worker, never by a controller):
/// merges a GOP assessment into the stored feedback of one spoken turn.
/// </summary>
public sealed record ApplyPronunciationScoreCommand(
    long TurnId,
    PronunciationAssessmentResult Assessment) : IRequest<bool>;

public sealed class ApplyPronunciationScoreCommandHandler
    : IRequestHandler<ApplyPronunciationScoreCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public ApplyPronunciationScoreCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(ApplyPronunciationScoreCommand request, CancellationToken cancellationToken)
    {
        var turn = await _context.AiPracticeTurns
            .FirstOrDefaultAsync(t => t.Id == request.TurnId, cancellationToken);
        if (AiPracticeJson.Read<AiTurnFeedbackDto>(turn?.FeedbackJson) is not { } feedback)
            return false;

        var merged = PronunciationFeedbackMerger.Merge(feedback, request.Assessment);
        turn!.FeedbackJson = JsonSerializer.Serialize(merged);
        await _context.SaveChangesAsync(cancellationToken);
        return true;
    }
}
