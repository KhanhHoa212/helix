using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>Stored turns -> DTOs, with a short-lived link to the learner's recording.</summary>
public static class AiTurnMapper
{
    internal const string RecordingPrefix = "uploads/speaking-recordings/";
    private static readonly TimeSpan AudioLinkLifetime = TimeSpan.FromMinutes(15);

    internal static TimeSpan PlaybackLifetime(AiPracticeTurn turn, DateTime utcNow)
    {
        // Older recordings share a prefix with other uploads and have no R2 expiry rule.
        if (turn.AudioStorageKey?.StartsWith(RecordingPrefix, StringComparison.Ordinal) != true)
            return AudioLinkLifetime;

        var remaining = turn.CreatedAt.AddDays(7).UtcDateTime - utcNow;
        return remaining < AudioLinkLifetime ? remaining : AudioLinkLifetime;
    }

    public static async Task<List<AiConversationTurnDto>> ToDtosAsync(
        IEnumerable<AiPracticeTurn> turns,
        IFileStorageService storage,
        IDateTimeService clock,
        CancellationToken cancellationToken)
    {
        var result = new List<AiConversationTurnDto>();
        foreach (var turn in turns.OrderBy(t => t.CreatedAt))
        {
            string? audioUrl = null;
            var lifetime = PlaybackLifetime(turn, clock.UtcNow);
            if (!string.IsNullOrWhiteSpace(turn.AudioStorageKey) && lifetime >= TimeSpan.FromSeconds(1))
            {
                try
                {
                    audioUrl = await storage.GetPresignedUrlAsync(turn.AudioStorageKey, lifetime, cancellationToken);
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
