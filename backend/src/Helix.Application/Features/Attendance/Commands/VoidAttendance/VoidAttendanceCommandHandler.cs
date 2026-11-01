using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Commands.VoidAttendance;

public sealed class VoidAttendanceCommandHandler(IApplicationDbContext db, ICurrentUserService currentUser,
    IDateTimeService clock, IAuditScope? auditScope = null) : IRequestHandler<VoidAttendanceCommand, AttendanceDto>
{
    public async Task<AttendanceDto> Handle(VoidAttendanceCommand request, CancellationToken ct)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(db, currentUser, ct);
        if (actor.Role != UserRole.Admin) throw new ForbiddenAccessException("Only an administrator may invalidate an attendance decision.");
        AttendanceDto result = null!;
        await db.ExecuteAttendanceAsync(actor.Id, request.SessionId, request.StudentId, async token =>
        {
            var current = await CurrentActorResolver.GetRequiredAsync(db, currentUser, token);
            if (current.Role != UserRole.Admin) throw new ForbiddenAccessException("Only an administrator may invalidate an attendance decision.");
            var record = await db.AttendanceRecords.SingleOrDefaultAsync(r => r.SessionId == request.SessionId && r.StudentId == request.StudentId, token)
                ?? throw new NotFoundException("Attendance", $"{request.SessionId}:{request.StudentId}");
            if (record.UpdatedAt != request.ExpectedUpdatedAt) throw new ConflictException("Attendance was changed by another request. Refresh and try again.");
            if (string.IsNullOrWhiteSpace(request.Reason)) throw new ValidationException("Reason", "Explain why this decision is invalid.");
            var previous = $"{record.ConfirmationState}:{record.Status}:{record.RecordingSource}";
            var previousRecordedBy = record.RecordedBy;
            var previousRecordedAt = record.RecordedAt;
            record.ConfirmationState = AttendanceConfirmationState.Voided;
            record.CorrectionReason = request.Reason.Trim();
            record.RecordedBy = current.Id;
            record.RecordedAt = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
            auditScope?.Enrich($"{request.SessionId}:{request.StudentId}", System.Text.Json.JsonSerializer.Serialize(new
                { Previous = previous, PreviousRecordedBy = previousRecordedBy, PreviousRecordedAt = previousRecordedAt, Current = "Voided", Reason = record.CorrectionReason },
                new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
            try { await db.SaveChangesAsync(token); }
            catch (DbUpdateConcurrencyException exception) { throw new ConflictException("Attendance was changed by another request. Refresh and try again.", exception); }
            var studentName = await db.Users.AsNoTracking().Where(u => u.Id == request.StudentId).Select(u => u.FullName).SingleAsync(token);
            result = new(record.Id, record.SessionId, record.StudentId, studentName, null, null, record.RecordedBy, record.RecordedAt,
                false, false, record.UpdatedAt) { RecordingState = "NotRecorded", RecordingSource = record.RecordingSource.ToString() };
        }, ct);
        return result;
    }
}
