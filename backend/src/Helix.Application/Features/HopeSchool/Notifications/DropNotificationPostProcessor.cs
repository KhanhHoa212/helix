using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Enrollments.Commands.DropStudent;
using MediatR;
using MediatR.Pipeline;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Notifications;

/// <summary>
/// Runs after a student was removed from a class (the Enrollments handler is untouched) and
/// notifies Hope School representatives when the removed student is one of theirs.
/// </summary>
public sealed class DropNotificationPostProcessor(
    IApplicationDbContext context,
    HopeSchoolPlacementNotifier notifier) : IRequestPostProcessor<DropStudentCommand, Unit>
{
    public async Task Process(DropStudentCommand request, Unit response, CancellationToken cancellationToken)
    {
        var studentName = await context.Users.AsNoTracking()
            .Where(u => u.Id == request.StudentId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken) ?? $"#{request.StudentId}";
        var className = await context.Classes.AsNoTracking()
            .Where(c => c.Id == request.ClassId)
            .Select(c => c.Name)
            .FirstOrDefaultAsync(cancellationToken) ?? $"#{request.ClassId}";

        await notifier.NotifyAsync(
            [request.StudentId],
            "Học viên Hope bị rút khỏi lớp",
            _ => $"{studentName} đã bị rút khỏi lớp {className}.",
            "/hope-school-rep/students?status=Moved",
            cancellationToken);
    }
}
