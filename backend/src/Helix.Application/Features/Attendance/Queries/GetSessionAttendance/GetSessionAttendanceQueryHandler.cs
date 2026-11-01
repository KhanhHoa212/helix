using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Queries.GetSessionAttendance;

public class GetSessionAttendanceQueryHandler : IRequestHandler<GetSessionAttendanceQuery, SessionAttendancePageDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetSessionAttendanceQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<SessionAttendancePageDto> Handle(GetSessionAttendanceQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var session = await _context.Sessions.AsNoTracking()
            .Where(item => item.Id == request.SessionId)
            .Select(item => new
            {
                item.ClassId,
                item.SessionDate,
                item.StartTime,
                item.Status,
                item.MentorId
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        var isMentor = actor.Role == UserRole.Mentor && session.MentorId == actor.Id;
        var isAdmin = actor.Role == UserRole.Admin;
        var roster = AttendanceRoster.ForSession(_context, request.SessionId, session.ClassId,
            session.SessionDate, session.StartTime);
        var isStudent = actor.Role == UserRole.Student
            && await roster.AnyAsync(student => student.Id == actor.Id, cancellationToken);
        if (!isMentor && !isAdmin && !isStudent)
        {
            throw new ForbiddenAccessException("Attendance is outside the user's allowed scope.");
        }

        var utcNow = DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc);
        var attendanceWindowOpen = session.Status != SessionStatus.Cancelled
            && AttendanceWindow.IsOpen(session.SessionDate, session.StartTime, utcNow);
        if (isStudent)
        {
            roster = roster.Where(item => item.Id == actor.Id);
        }

        var totalCount = await roster.CountAsync(cancellationToken);
        var scopedRecords = _context.AttendanceRecords.AsNoTracking().Where(record => record.SessionId == request.SessionId
            && roster.Any(student => student.Id == record.StudentId));
        var confirmed = await scopedRecords.CountAsync(record => record.ConfirmationState == AttendanceConfirmationState.Confirmed, cancellationToken);
        var review = await scopedRecords.CountAsync(record => record.ConfirmationState == AttendanceConfirmationState.NeedsReview, cancellationToken);
        var summary = new SessionAttendanceSummaryDto(totalCount, confirmed,
            await scopedRecords.CountAsync(record => record.ConfirmationState == AttendanceConfirmationState.Confirmed && record.Status == AttendanceStatus.Present, cancellationToken),
            await scopedRecords.CountAsync(record => record.ConfirmationState == AttendanceConfirmationState.Confirmed && record.Status == AttendanceStatus.Absent, cancellationToken),
            review, totalCount - confirmed - review);
        if (session.Status == SessionStatus.Cancelled) summary = new(0, 0, 0, 0, 0, 0, false);
        var rows = await roster
            .OrderBy(item => item.FullName)
            .ThenBy(item => item.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(item => new
            {
                StudentId = item.Id,
                item.FullName,
                Record = _context.AttendanceRecords
                    .Where(record => record.SessionId == request.SessionId && record.StudentId == item.Id)
                    .Select(record => new
                    {
                        Id = (long?)record.Id,
                        record.Status,
                        record.ConfirmationState,
                        record.RecordingSource,
                        record.Note,
                        record.RecordedBy,
                        record.RecordedAt,
                        record.IsLocked,
                        UpdatedAt = (DateTimeOffset?)record.UpdatedAt
                    })
                    .SingleOrDefault()
            })
            .ToListAsync(cancellationToken);

        return new SessionAttendancePageDto
        {
            Items = rows.Select(row => new AttendanceDto(
                row.Record?.Id,
                request.SessionId,
                row.StudentId,
                row.FullName,
                session.Status != SessionStatus.Cancelled && row.Record?.ConfirmationState == AttendanceConfirmationState.Confirmed ? row.Record.Status : null,
                row.Record?.Note,
                row.Record?.RecordedBy,
                row.Record?.RecordedAt,
                session.Status != SessionStatus.Cancelled && row.Record?.ConfirmationState == AttendanceConfirmationState.Confirmed,
                session.Status == SessionStatus.Cancelled || !isAdmin && (row.Record?.IsLocked == true || !attendanceWindowOpen),
                row.Record?.UpdatedAt, new DateTimeOffset(utcNow), AttendanceWindow.EndsAt(session.SessionDate),
                AttendanceWindow.StartsAt(session.SessionDate, session.StartTime))
                {
                    RecordingState = session.Status == SessionStatus.Cancelled ? "NotApplicable"
                        : row.Record?.ConfirmationState == AttendanceConfirmationState.Confirmed ? "Confirmed"
                        : row.Record?.ConfirmationState == AttendanceConfirmationState.NeedsReview ? "NeedsReview" : "NotRecorded",
                    RecordingSource = row.Record?.RecordingSource.ToString()
                }).ToList(),
            Summary = summary,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
