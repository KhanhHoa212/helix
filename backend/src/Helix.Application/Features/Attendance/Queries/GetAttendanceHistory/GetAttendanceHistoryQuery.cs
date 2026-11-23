using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Queries.GetAttendanceHistory;

public record AttendanceHistoryRowDto(long Id, long SessionId, long StudentId, string StudentName, DateOnly SessionDate,
    TimeOnly StartTime, TimeOnly EndTime, string? SessionTitle, AttendanceStatus Status, string? Note, string? RecordedBy, DateTimeOffset? RecordedAt);
public record GetAttendanceHistoryQuery(long ClassId, DateOnly? FromDate = null, DateOnly? ToDate = null,
    long? StudentId = null, string? Search = null, int PageNumber = 1, int PageSize = 10) : IRequest<PagedResponse<AttendanceHistoryRowDto>>;

public class GetAttendanceHistoryQueryValidator : AbstractValidator<GetAttendanceHistoryQuery>
{
    public GetAttendanceHistoryQueryValidator()
    {
        RuleFor(x => x.ClassId).GreaterThan(0);
        RuleFor(x => x.StudentId).GreaterThan(0).When(x => x.StudentId.HasValue);
        RuleFor(x => x.Search).MaximumLength(100);
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x).Must(x => !x.FromDate.HasValue || !x.ToDate.HasValue || x.FromDate <= x.ToDate)
            .WithMessage("Start date must not be after end date.");
    }
}

internal static class AttendanceHistoryAccess
{
    public static async Task RequireAsync(IApplicationDbContext context, AuthenticatedActor actor, long classId, CancellationToken token)
    {
        var item = await context.Classes.AsNoTracking().Where(c => c.Id == classId).Select(c => new { c.MentorId }).SingleOrDefaultAsync(token)
            ?? throw new NotFoundException(nameof(Class), classId);
        if (actor.Status != UserStatus.Active || !(actor.Role is UserRole.Admin or UserRole.Coordinator || actor.Role == UserRole.Mentor && actor.Id == item.MentorId))
            throw new ForbiddenAccessException("Attendance history is outside your assigned scope.");
    }

    public static IQueryable<AttendanceHistoryRowDto> Rows(IApplicationDbContext context, long classId,
        DateOnly? from, DateOnly? to, long? studentId, string? search)
    {
        var query = context.AttendanceRecords.AsNoTracking().Where(r => r.Session.ClassId == classId && r.Session.Status != SessionStatus.Cancelled);
        if (from.HasValue) query = query.Where(r => r.Session.SessionDate >= from.Value);
        if (to.HasValue) query = query.Where(r => r.Session.SessionDate <= to.Value);
        if (studentId.HasValue) query = query.Where(r => r.StudentId == studentId.Value);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(r => r.Student.FullName.ToLower().Contains(term));
        }
        return query.OrderByDescending(r => r.Session.SessionDate).ThenByDescending(r => r.Session.StartTime)
            .ThenBy(r => r.Student.FullName).ThenBy(r => r.Id)
            .Select(r => new AttendanceHistoryRowDto(r.Id, r.SessionId, r.StudentId, r.Student.FullName, r.Session.SessionDate,
                r.Session.StartTime, r.Session.EndTime, r.Session.Title, r.Status, r.Note, r.Recorder == null ? null : r.Recorder.FullName, r.RecordedAt));
    }
}

public class GetAttendanceHistoryQueryHandler(IApplicationDbContext context, ICurrentUserService user)
    : IRequestHandler<GetAttendanceHistoryQuery, PagedResponse<AttendanceHistoryRowDto>>
{
    public async Task<PagedResponse<AttendanceHistoryRowDto>> Handle(GetAttendanceHistoryQuery request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        // Students read only their own records, so one call replaces a request per session.
        var ownOnly = actor.Role == UserRole.Student;
        if (ownOnly && actor.Status != UserStatus.Active)
            throw new ForbiddenAccessException("Attendance history is outside your assigned scope.");
        if (!ownOnly) await AttendanceHistoryAccess.RequireAsync(context, actor, request.ClassId, token);
        var query = AttendanceHistoryAccess.Rows(context, request.ClassId, request.FromDate, request.ToDate,
            ownOnly ? actor.Id : request.StudentId, ownOnly ? null : request.Search);
        var count = await query.CountAsync(token);
        var items = await query.Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize).ToListAsync(token);
        return new() { Items = items, TotalCount = count, PageNumber = request.PageNumber, PageSize = request.PageSize };
    }
}
