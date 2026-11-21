using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Commands.DropStudent;

public class DropStudentCommandHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<DropStudentCommand, Unit>
{
    public async Task<Unit> Handle(DropStudentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Coordinator or UserRole.Admin))
            throw new ForbiddenAccessException("Only academic administrators may remove students from a class.");

        // Same class row/enrollment locks as transfer: a concurrent transfer or enrollment
        // of this student cannot interleave with the removal.
        await context.ExecuteClassEnrollmentAsync(actor.Id, request.ClassId, request.ClassId,
            async token => await DropLockedAsync(request, token), cancellationToken);
        return Unit.Value;
    }

    private async Task DropLockedAsync(DropStudentCommand request, CancellationToken cancellationToken)
    {
        var classStatus = await context.Classes.AsNoTracking()
            .Where(c => c.Id == request.ClassId)
            .Select(c => (ClassStatus?)c.Status)
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Class), request.ClassId);

        // A finished class is history: its roster is no longer edited.
        if (classStatus is ClassStatus.Completed or ClassStatus.Archived)
            throw new ConflictException(
                "Students cannot be removed from a completed or archived class.",
                EnrollmentConflictCodes.ClassClosed);

        var enrollment = await context.Enrollments.SingleOrDefaultAsync(item =>
                item.StudentId == request.StudentId && item.ClassId == request.ClassId
                    && item.Status == EnrollmentStatus.Active, cancellationToken)
            ?? throw new ConflictException(
                "The student is not actively enrolled in this class.",
                EnrollmentConflictCodes.NotEnrolled);

        enrollment.Status = EnrollmentStatus.Dropped;
        enrollment.UnenrolledAt = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        await context.SaveChangesAsync(cancellationToken);
    }
}
