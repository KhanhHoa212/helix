using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.ScheduleAssignment;

public record ScheduleAssignmentCommand(long AssignmentId, DateTimeOffset? PublishAt, DateTimeOffset ExpectedUpdatedAt) : IRequest<AssignmentDto>;

public class ScheduleAssignmentCommandValidator : AbstractValidator<ScheduleAssignmentCommand>
{
    public ScheduleAssignmentCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}

public class ScheduleAssignmentCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<ScheduleAssignmentCommand, AssignmentDto>
{
    public async Task<AssignmentDto> Handle(ScheduleAssignmentCommand request, CancellationToken token)
    {
        AssignmentDto result = null!;
        await context.ExecuteAssignmentRevisionAsync(request.AssignmentId, async locked =>
        {
            var actor = await CurrentActorResolver.GetRequiredAsync(context, user, locked);
            var a = await context.Assignments.Include(a => a.Class).Include(a => a.SkillArea).Include(a => a.Exercise)
                .Include(a => a.Attachments).SingleOrDefaultAsync(a => a.Id == request.AssignmentId, locked)
                ?? throw new NotFoundException(nameof(Assignment), request.AssignmentId);
            AssignmentAccess.RequireAssignedMentor(actor, a.Class.MentorId);
            if (a.UpdatedAt != request.ExpectedUpdatedAt) throw new ConflictException("The assignment was changed by another request. Refresh and try again.");
            if (a.Status != AssignmentStatus.Draft) throw new ConflictException("Only a draft assignment can be scheduled.");
            var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
            if (request.PublishAt.HasValue)
            {
                if (request.PublishAt <= now || request.PublishAt >= a.Deadline)
                    throw new ConflictException("Schedule publication in the future and before the submission deadline.");
                if (a.SessionId.HasValue && await context.Sessions.AnyAsync(s => s.Id == a.SessionId && s.Status == SessionStatus.Cancelled, locked))
                    throw new ConflictException("Assignments cannot be published in a cancelled session.");
                AssignmentPublicationReadiness.Require(a, now);
                a.ScheduledPublishAt = request.PublishAt.Value.ToUniversalTime();
                a.ScheduledPublishBy = actor.Id;
                a.ScheduledContentHash = AssignmentPublicationReadiness.Fingerprint(a);
                a.ScheduleFailure = null;
            }
            else AssignmentPublicationReadiness.ClearSchedule(a);
            try { await context.SaveChangesAsync(locked); }
            catch (DbUpdateConcurrencyException e) { throw new ConflictException("The assignment was changed by another request. Refresh and try again.", e); }
            result = AssignmentMapping.ToDto(a, a.Class.Name, a.SkillArea.Name, now);
        }, token);
        return result;
    }
}

// Worker-only command: not exposed by any controller and never impersonates an HTTP principal.
public record ProcessScheduledAssignmentCommand(long AssignmentId) : IRequest<bool>;

public class ProcessScheduledAssignmentCommandHandler(IApplicationDbContext context, IDateTimeService clock, IAppNotificationPublisher publisher)
    : IRequestHandler<ProcessScheduledAssignmentCommand, bool>
{
    public async Task<bool> Handle(ProcessScheduledAssignmentCommand request, CancellationToken token)
    {
        var processed = false;
        await context.ExecuteScheduledPublicationAsync(request.AssignmentId, async locked =>
        {
            var a = await context.Assignments.Include(a => a.Class).Include(a => a.Exercise).Include(a => a.Attachments)
                .SingleOrDefaultAsync(a => a.Id == request.AssignmentId, locked);
            var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
            if (a is null || a.Status != AssignmentStatus.Draft || a.ScheduledPublishAt is null || a.ScheduledPublishAt > now) return;
            var owner = a.ScheduledPublishBy;
            string? failure = null;
            if (owner != a.Class.MentorId || !await context.Users.AnyAsync(u => u.Id == owner && u.Role == UserRole.Mentor && u.Status == UserStatus.Active, locked))
                failure = "MentorChanged";
            else if (a.Deadline <= now) failure = "DeadlineExpired";
            else if (a.ScheduledContentHash != AssignmentPublicationReadiness.Fingerprint(a)) failure = "RevisionChanged";
            else if (a.SessionId.HasValue && await context.Sessions.AnyAsync(s => s.Id == a.SessionId && s.Status == SessionStatus.Cancelled, locked)) failure = "SessionCancelled";
            else
            {
                try { AssignmentPublicationReadiness.Require(a, now); }
                catch (ConflictException) { failure = "NotReady"; }
            }
            AssignmentPublicationReadiness.ClearSchedule(a);
            a.ScheduleFailure = failure;
            if (failure is null)
            {
                a.Status = AssignmentStatus.Published;
                var ids = await context.Enrollments.AsNoTracking().Where(e => e.ClassId == a.ClassId && e.Status == EnrollmentStatus.Active)
                    .Select(e => e.StudentId).Distinct().ToListAsync(locked);
                publisher.EnqueueMany(ids, NotificationType.NewAssignment, "Bài tập mới", a.Title, $"/student/assignments/{a.Id}");
            }
            else if (owner.HasValue)
                publisher.Enqueue(owner.Value, NotificationType.AssignmentScheduleFailed, "Lịch phát hành bài tập đã dừng", a.Title, $"/mentor/assignments?classId={a.ClassId}");
            await context.SaveChangesAsync(locked);
            processed = true;
        }, token);
        if (processed) await publisher.DispatchQueuedRealtimeAsync(token);
        return processed;
    }
}
