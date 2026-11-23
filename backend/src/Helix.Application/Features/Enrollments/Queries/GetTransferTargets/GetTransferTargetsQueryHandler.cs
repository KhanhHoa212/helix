using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Enrollments.Common;
using Helix.Application.Features.Enrollments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Queries.GetTransferTargets;

// ScheduleSlots is a value-converted JSON/text column, not a queryable EF collection.
public sealed record TransferTargetRow(long Id, string Name, string? MentorName, short Capacity,
    int ActiveEnrollmentsCount, DateOnly? StartDate, DateOnly? EndDate, string? SchedulePattern,
    List<ClassScheduleSlot>? ScheduleSlots);

public class GetTransferTargetsQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetTransferTargetsQuery, PagedResponse<TransferTargetDto>>
{
    public async Task<PagedResponse<TransferTargetDto>> Handle(GetTransferTargetsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator))
            throw new ForbiddenAccessException("Only academic administrators may transfer students.");

        var utcNow = clock.UtcNow;
        var source = await TransferEligibility.States(context, utcNow)
            .SingleOrDefaultAsync(c => c.Id == request.SourceClassId, cancellationToken)
            ?? throw new NotFoundException(nameof(Class), request.SourceClassId);
        TransferEligibility.RequireAvailable(source);
        if (!await context.Users.AsNoTracking().AnyAsync(u => u.Id == request.StudentId
                && u.Role == UserRole.Student && u.Status == UserStatus.Active, cancellationToken))
            throw new ConflictException("The student account is not active.");
        if (!await context.Enrollments.AsNoTracking().AnyAsync(e => e.StudentId == request.StudentId
                && e.ClassId == source.Id && e.Status == EnrollmentStatus.Active, cancellationToken))
            throw new ConflictException("The student is not actively enrolled in the source class.");

        var query = BuildCandidates(context, source.Id, source.CourseId, request.StudentId, utcNow, request.Search);
        var count = await query.CountAsync(cancellationToken);
        var items = await BuildPage(query, request.PageNumber, request.PageSize).ToListAsync(cancellationToken);
        return new PagedResponse<TransferTargetDto>
        {
            Items = items.Select(c => new TransferTargetDto(c.Id, c.Name, c.MentorName, c.Capacity,
                c.ActiveEnrollmentsCount, c.StartDate, c.EndDate, c.SchedulePattern,
                c.ScheduleSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList())).ToList(),
            TotalCount = count, PageNumber = request.PageNumber, PageSize = request.PageSize
        };
    }

    public static IQueryable<Class> BuildCandidates(IApplicationDbContext context, long sourceId, long courseId,
        long studentId, DateTime utcNow, string? search)
    {
        var available = TransferEligibility.Available(TransferEligibility.States(context, utcNow)).Select(c => c.Id);
        var query = context.Classes.AsNoTracking().Where(c => c.Id != sourceId && c.CourseId == courseId
            && available.Contains(c.Id)
            && context.Enrollments.Count(e => e.ClassId == c.Id && e.Status == EnrollmentStatus.Active) < c.Capacity
            && !context.Enrollments.Any(e => e.ClassId == c.Id && e.StudentId == studentId && e.Status == EnrollmentStatus.Active));
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c => c.Name.ToLower().Contains(term)
                || c.Mentor != null && c.Mentor.FullName.ToLower().Contains(term));
        }
        return query;
    }

    public static IQueryable<TransferTargetRow> BuildPage(IQueryable<Class> query, int page, int pageSize) =>
        query.OrderBy(c => c.Name).ThenBy(c => c.Id).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(c => new TransferTargetRow(c.Id, c.Name, c.Mentor != null ? c.Mentor.FullName : null,
                c.Capacity, c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active), c.StartDate, c.EndDate,
                c.SchedulePattern, c.ScheduleSlots));
}
