using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignment;

// Internal command; never exposed through an HTTP endpoint.
public record ProcessAssignmentFileDeletionsCommand : IRequest;

public class ProcessAssignmentFileDeletionsCommandHandler(IApplicationDbContext context, IFileStorageService storage,
    ILogger<ProcessAssignmentFileDeletionsCommandHandler> logger) : IRequestHandler<ProcessAssignmentFileDeletionsCommand>
{
    private const int BatchSize = 50;

    // Visibility timeout: a crashed batch becomes eligible again only after this window,
    // so a second instance can never work on the same row concurrently.
    private static readonly TimeSpan Lease = TimeSpan.FromMinutes(5);

    public async Task Handle(ProcessAssignmentFileDeletionsCommand request, CancellationToken cancellationToken)
    {
        var jobs = await context.ClaimAssignmentFileDeletionsAsync(
            BatchSize, Lease, DateTimeOffset.UtcNow, cancellationToken);
        foreach (var job in jobs)
        {
            var deleted = false;
            try { deleted = await storage.DeleteFileAsync(job.StorageKey, cancellationToken); }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested) { throw; }
            catch (Exception exception) { logger.LogWarning("Assignment file cleanup {JobId} failed ({ErrorType}).", job.Id, exception.GetType().Name); }
            if (deleted) context.AssignmentFileDeletions.Remove(job);
            else job.RetryAt = DateTimeOffset.UtcNow.AddMinutes(1);
        }
        // Storage deletion is idempotent: a crash before this save safely retries
        // once the claim lease elapses.
        if (jobs.Count > 0) await context.SaveChangesAsync(cancellationToken);
    }
}
