using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>The student's "recent videos" in the listening lobby, whichever mode they opened a video in.</summary>
public static class ListeningVisits
{
    /// <summary>
    /// Keeps the video in the student's "recent" list as soon as its quiz or dictation is ready, before it is finished.
    /// The exercise is already made, so a problem here must never fail the request.
    /// </summary>
    public static async Task RememberOpenedAsync(
        IApplicationDbContext context,
        IDateTimeService clock,
        long? studentId,
        string videoId,
        CancellationToken cancellationToken)
    {
        if (studentId is not { } id) return;

        try
        {
            var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
            var row = await context.StudentListeningVideos
                .FirstOrDefaultAsync(v => v.StudentId == id && v.VideoId == videoId, cancellationToken);
            if (row is null)
                context.StudentListeningVideos.Add(
                    new StudentListeningVideo { StudentId = id, VideoId = videoId, LastOpenedAt = now });
            else
                row.LastOpenedAt = now;
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            // Opened twice at the same moment (the other request kept it) or the database hiccuped.
        }
    }
}
