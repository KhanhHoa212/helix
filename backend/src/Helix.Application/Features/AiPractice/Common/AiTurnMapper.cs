using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>Stored turns -> DTOs, with a short-lived link to the learner's recording.</summary>
public static class AiTurnMapper
{
    private static readonly TimeSpan AudioLinkLifetime = TimeSpan.FromMinutes(15);

    public static async Task<List<AiConversationTurnDto>> ToDtosAsync(
        IEnumerable<AiPracticeTurn> turns,
        IFileStorageService storage,
        CancellationToken cancellationToken)
    {
        var result = new List<AiConversationTurnDto>();
        foreach (var turn in turns.OrderBy(t => t.CreatedAt))
        {
            string? audioUrl = null;
            if (!string.IsNullOrWhiteSpace(turn.AudioStorageKey))
            {
                try
                {
                    audioUrl = await storage.GetPresignedUrlAsync(turn.AudioStorageKey, AudioLinkLifetime, cancellationToken);
                }
                catch (Exception) when (!cancellationToken.IsCancellationRequested)
                {
                    // Recording unavailable: the turn is still shown, just without playback.
                }
            }

            result.Add(new AiConversationTurnDto(
                Id: turn.Id.ToString(),
                Role: turn.Role,
                Content: turn.Content,
                CreatedAt: turn.CreatedAt,
                AudioUrl: audioUrl,
                Feedback: AiPracticeJson.Read<AiTurnFeedbackDto>(turn.FeedbackJson),
                SuggestedReplies: AiPracticeJson.Read<List<string>>(turn.SuggestedRepliesJson)));
        }
        return result;
    }
}
