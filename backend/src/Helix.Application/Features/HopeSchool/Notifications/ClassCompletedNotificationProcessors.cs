using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Enums;
using MediatR.Pipeline;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Notifications;

/// <summary>Per-request memory of a class's status before UpdateClass runs.</summary>
public sealed class ClassStatusBeforeUpdate
{
    public ClassStatus? Status { get; set; }
}

/// <summary>Remembers the class status before the update, so only a real change to Completed notifies.</summary>
public sealed class ClassStatusBeforeUpdatePreProcessor(
    IApplicationDbContext context,
    ClassStatusBeforeUpdate before) : IRequestPreProcessor<UpdateClassCommand>
{
    public async Task Process(UpdateClassCommand request, CancellationToken cancellationToken)
    {
        before.Status = await context.Classes.AsNoTracking()
            .Where(c => c.Id == request.Id)
            .Select(c => (ClassStatus?)c.Status)
            .FirstOrDefaultAsync(cancellationToken);
    }
}

/// <summary>
/// After a coordinator marks a class Completed (the Classes handler is untouched), tells
/// Hope School representatives if the class holds Hope School students.
/// </summary>
public sealed class ClassCompletedNotificationPostProcessor(
    IApplicationDbContext context,
    ClassStatusBeforeUpdate before,
    HopeSchoolPlacementNotifier notifier) : IRequestPostProcessor<UpdateClassCommand, ClassDto>
{
    public async Task Process(UpdateClassCommand request, ClassDto response, CancellationToken cancellationToken)
    {
        if (request.Status != ClassStatus.Completed || before.Status is null or ClassStatus.Completed)
            return;

        var studentIds = await context.Enrollments.AsNoTracking()
            .Where(e => e.ClassId == request.Id && e.Status == EnrollmentStatus.Active)
            .Select(e => e.StudentId)
            .ToListAsync(cancellationToken);

        await notifier.NotifyAsync(
            studentIds,
            "Lớp có học viên Hope đã kết thúc",
            count => $"Lớp {request.Name} đã kết thúc. Lớp có {count} học viên Hope School.",
            $"/hope-school-rep/classes/{request.Id}",
            cancellationToken);
    }
}
