using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Commands.TransferStudent;

public class TransferStudentCommandHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<TransferStudentCommand, Unit>
{
    public async Task<Unit> Handle(TransferStudentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Coordinator or UserRole.Admin))
            throw new ForbiddenAccessException("Only academic administrators may transfer students.");
        await context.ExecuteClassEnrollmentAsync(actor.Id, request.SourceClassId, request.TargetClassId,
            async token => await TransferLockedAsync(request, token), cancellationToken);
        return Unit.Value;
    }

    private async Task TransferLockedAsync(TransferStudentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Coordinator or UserRole.Admin))
            throw new ForbiddenAccessException("Only academic administrators may transfer students.");

        var classes = await context.Classes.AsNoTracking()
            .Where(item => item.Id == request.SourceClassId || item.Id == request.TargetClassId)
            .ToListAsync(cancellationToken);
        var source = classes.SingleOrDefault(item => item.Id == request.SourceClassId)
            ?? throw new NotFoundException(nameof(Class), request.SourceClassId);
        var target = classes.SingleOrDefault(item => item.Id == request.TargetClassId)
            ?? throw new NotFoundException(nameof(Class), request.TargetClassId);
        if (source.Id == target.Id) throw new ConflictException("Choose a different target class.");
        if (source.CourseId != target.CourseId)
            throw new ConflictException("Students can only transfer between classes in the same course.");
        if (classes.Any(item => item.Status is ClassStatus.Completed or ClassStatus.Archived))
            throw new ConflictException("Transfers are unavailable for completed or archived classes.");

        var sessions = await context.Sessions.AsNoTracking()
            .Where(item => (item.ClassId == source.Id || item.ClassId == target.Id)
                && item.Status != SessionStatus.Cancelled)
            .Select(item => new { item.SessionDate, item.StartTime, item.Status })
            .ToListAsync(cancellationToken);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        if (sessions.Any(item => item.Status == SessionStatus.Done ||
                new DateTimeOffset(item.SessionDate.ToDateTime(item.StartTime), TimeSpan.FromHours(7)) <= now))
            throw new ConflictException("Transfers close when the first session of either class starts.");

        var enrollment = await context.Enrollments.SingleOrDefaultAsync(item =>
            item.StudentId == request.StudentId && item.ClassId == source.Id
                && item.Status == EnrollmentStatus.Active, cancellationToken)
            ?? throw new ConflictException("The student is not actively enrolled in the source class.");
        if (await context.Enrollments.AnyAsync(item => item.StudentId == request.StudentId
                && item.ClassId == target.Id && item.Status == EnrollmentStatus.Active, cancellationToken))
            throw new ConflictException("The student is already enrolled in the target class.");
        var activeCount = await context.Enrollments.CountAsync(item =>
            item.ClassId == target.Id && item.Status == EnrollmentStatus.Active, cancellationToken);
        if (activeCount >= target.Capacity) throw new ConflictException("The target class is full.");
        var validStudent = await context.Users.AsNoTracking().AnyAsync(item =>
            item.Id == request.StudentId && item.Role == UserRole.Student && item.Status == UserStatus.Active, cancellationToken);
        if (!validStudent) throw new ConflictException("The student account is not active.");

        enrollment.Status = EnrollmentStatus.Transferred;
        enrollment.UnenrolledAt = now;
        enrollment.TransferredToClassId = target.Id;
        context.Enrollments.Add(new Enrollment
        {
            ClassId = target.Id,
            StudentId = request.StudentId,
            Status = EnrollmentStatus.Active,
            EnrolledAt = now
        });
        await context.SaveChangesAsync(cancellationToken);
    }
}
