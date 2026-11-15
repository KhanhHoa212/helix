using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Enrollments.Commands.TransferStudent;
using MediatR;
using MediatR.Pipeline;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Notifications;

/// <summary>
/// Runs after a transfer succeeded (the Enrollments handler is untouched) and notifies
/// Hope School representatives when the transferred student is one of theirs.
/// </summary>
public sealed class TransferNotificationPostProcessor(
    IApplicationDbContext context,
    HopeSchoolPlacementNotifier notifier) : IRequestPostProcessor<TransferStudentCommand, Unit>
{
    public async Task Process(TransferStudentCommand request, Unit response, CancellationToken cancellationToken)
    {
        var names = await context.Classes.AsNoTracking()
            .Where(c => c.Id == request.SourceClassId || c.Id == request.TargetClassId)
            .Select(c => new { c.Id, c.Name })
            .ToListAsync(cancellationToken);
        var studentName = await context.Users.AsNoTracking()
            .Where(u => u.Id == request.StudentId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken) ?? $"#{request.StudentId}";
        var from = names.FirstOrDefault(c => c.Id == request.SourceClassId)?.Name ?? $"#{request.SourceClassId}";
        var to = names.FirstOrDefault(c => c.Id == request.TargetClassId)?.Name ?? $"#{request.TargetClassId}";

        await notifier.NotifyAsync(
            [request.StudentId],
            "Học viên Hope được chuyển lớp",
            _ => $"{studentName} đã được chuyển từ lớp {from} sang lớp {to}.",
            "/hope-school-rep/students?status=Moved",
            cancellationToken);
    }
}
