using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignment;

// Internal command; never exposed through an HTTP endpoint.
public record ProcessAssignmentFileDeletionsCommand : IRequest;

public class ProcessAssignmentFileDeletionsCommandHandler(IApplicationDbContext context, IFileStorageService storage,
    ILogger<ProcessAssignmentFileDeletionsCommandHandler> logger) : IRequestHandler<ProcessAssignmentFileDeletionsCommand>
{
    public async Task Handle(ProcessAssignmentFileDeletionsCommand request, CancellationToken cancellationToken)
    {
        var jobs = await context.AssignmentFileDeletions.Where(x => x.RetryAt <= DateTimeOffset.UtcNow)
            .OrderBy(x => x.RetryAt).ThenBy(x => x.Id).Take(50).ToListAsync(cancellationToken);
        foreach (var job in jobs)
        {
            var deleted = false;
            try { deleted = await storage.DeleteFileAsync(job.StorageKey, cancellationToken); }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested) { throw; }
            catch (Exception exception) { logger.LogWarning("Assignment file cleanup {JobId} failed ({ErrorType}).", job.Id, exception.GetType().Name); }
            if (deleted) context.AssignmentFileDeletions.Remove(job);
            else job.RetryAt = DateTimeOffset.UtcNow.AddMinutes(1);
        }
        // Storage deletion is idempotent: a crash before this save safely retries.
        if (jobs.Count > 0) await context.SaveChangesAsync(cancellationToken);
    }
}
