using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Commands.RecordAttendance;

public class RecordAttendanceCommandHandler : IRequestHandler<RecordAttendanceCommand, AttendanceDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope? _auditScope;

    public RecordAttendanceCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock, IAuditScope? auditScope = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
    }

    public async Task<AttendanceDto> Handle(RecordAttendanceCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Mentor or UserRole.Admin))
            throw new ForbiddenAccessException("Only the assigned mentor or an administrator may record attendance.");
        AttendanceDto? result = null;
        await _context.ExecuteAttendanceAsync(actor.Id, request.SessionId, request.StudentId,
            async token => result = await RecordLockedAsync(request, token), cancellationToken);
        return result ?? throw new InvalidOperationException("The attendance transaction did not execute.");
    }

    private async Task<AttendanceDto> RecordLockedAsync(RecordAttendanceCommand request, CancellationToken cancellationToken)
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

        var isAdmin = actor.Role == UserRole.Admin;
        if (!isAdmin && (actor.Role != UserRole.Mentor || session.MentorId != actor.Id))
        {
            throw new ForbiddenAccessException("Only the assigned mentor or an administrator may record attendance.");
        }

        if (session.Status == SessionStatus.Cancelled)
        {
            throw new ConflictException("Attendance cannot be recorded for a cancelled session.");
        }

        var student = await AttendanceRoster.ForSession(_context, request.SessionId, session.ClassId,
                session.SessionDate, session.StartTime)
            .Where(item => item.Id == request.StudentId)
            .Select(item => new { item.Id, item.FullName })
            .SingleOrDefaultAsync(cancellationToken);
        if (student is null)
        {
            throw new ConflictException("The student is not on this session's roster.");
        }

        var utcNow = DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc);
        var now = new DateTimeOffset(utcNow);
        var attendanceWindowOpen = AttendanceWindow.IsOpen(session.SessionDate, session.StartTime, utcNow);
        if (!isAdmin && !attendanceWindowOpen)
        {
            throw new ConflictException(
                "Attendance opens at the session start time and closes at midnight (Vietnam time).");
        }

        var record = await _context.AttendanceRecords
            .SingleOrDefaultAsync(item => item.SessionId == request.SessionId && item.StudentId == request.StudentId, cancellationToken);

        if (request.Status is not (AttendanceStatus.Present or AttendanceStatus.Absent))
            throw new ValidationException("Status", "Choose Present or Absent.");
        var previous = record is null ? "NotRecorded" : $"{record.ConfirmationState}:{record.Status}:{record.RecordingSource}";
        if (record == null && request.ExpectedUpdatedAt.HasValue)
            throw new ConflictException("Attendance no longer matches the loaded record. Refresh and try again.");
        if (record != null && (!request.ExpectedUpdatedAt.HasValue || record.UpdatedAt != request.ExpectedUpdatedAt.Value))
            throw new ConflictException("Attendance was changed by another request. Refresh and try again.");
        if (record != null && !isAdmin && record.IsLocked)
            throw new ConflictException("The attendance correction period has expired.");
        var previousRecordedBy = record?.RecordedBy;
        var previousRecordedAt = record?.RecordedAt;
        var correction = (record != null && (record.ConfirmationState == AttendanceConfirmationState.NeedsReview
            || record.ConfirmationState == AttendanceConfirmationState.Confirmed && record.Status != request.Status))
            || isAdmin && !attendanceWindowOpen;
        if (correction && string.IsNullOrWhiteSpace(request.CorrectionReason))
            throw new ValidationException("CorrectionReason", "Explain the attendance correction.", "ATTENDANCE_CORRECTION_REASON_REQUIRED");

        if (record is null)
        {
            record = new AttendanceRecord
            {
                SessionId = request.SessionId,
                StudentId = request.StudentId,
                Status = request.Status,
                Note = Normalize(request.Note),
                RecordedBy = actor.Id,
                RecordedAt = now,
                ConfirmationState = AttendanceConfirmationState.Confirmed,
                RecordingSource = AttendanceRecordingSource.Manual,
                CorrectionReason = Normalize(request.CorrectionReason)
            };
            _context.AttendanceRecords.Add(record);
        }
        else
        {
            record.Status = request.Status;
            record.Note = Normalize(request.Note);
            record.RecordedBy = actor.Id;
            record.RecordedAt = now;
            record.ConfirmationState = AttendanceConfirmationState.Confirmed;
            record.RecordingSource = AttendanceRecordingSource.Manual;
            record.CorrectionReason = Normalize(request.CorrectionReason);
        }

        _auditScope?.Enrich($"{request.SessionId}:{request.StudentId}",
            System.Text.Json.JsonSerializer.Serialize(new { Previous = previous, PreviousRecordedBy = previousRecordedBy, PreviousRecordedAt = previousRecordedAt, Current = $"Confirmed:{record.Status}:Manual", Reason = record.CorrectionReason },
                new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("Attendance was updated by another request. Refresh and try again.", exception);
        }

        return new AttendanceDto(
            record.Id, request.SessionId, request.StudentId, student.FullName,
            record.Status, record.Note, record.RecordedBy, record.RecordedAt,
            true, !isAdmin && (record.IsLocked || !attendanceWindowOpen),
            record.UpdatedAt, now, AttendanceWindow.EndsAt(session.SessionDate),
            AttendanceWindow.StartsAt(session.SessionDate, session.StartTime))
            { RecordingState = "Confirmed", RecordingSource = "Manual" };
    }

    private static string? Normalize(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
