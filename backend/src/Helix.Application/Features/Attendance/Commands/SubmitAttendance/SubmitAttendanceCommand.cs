using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
namespace Helix.Application.Features.Attendance.Commands.SubmitAttendance;

public record AttendanceMark(long StudentId, AttendanceStatus Status, string? Note, DateTimeOffset? ExpectedUpdatedAt);
public record SubmitAttendanceCommand(long SessionId, IReadOnlyList<AttendanceMark> Marks) : IRequest<int>, IAuditableCommand
{
    public string AuditAction => "Attendance.SheetSaved";
    public string AuditEntityType => "Attendance";
    public string AuditEntityId => SessionId.ToString();
    public string AuditDetails => $"Roster size={Marks.Count}";
}
public class SubmitAttendanceCommandValidator : AbstractValidator<SubmitAttendanceCommand>
{
    public SubmitAttendanceCommandValidator()
    {
        RuleFor(x => x.SessionId).GreaterThan(0);
        RuleFor(x => x.Marks).NotNull().NotEmpty().Must(m => m is not null && m.Count <= 1000 && m.All(r => r is not null) && m.Select(r => r.StudentId).Distinct().Count() == m.Count);
        RuleForEach(x => x.Marks).NotNull().ChildRules(mark =>
        {
            mark.RuleFor(x => x.StudentId).GreaterThan(0);
            mark.RuleFor(x => x.Status).Must(s => s is AttendanceStatus.Present or AttendanceStatus.Absent);
            mark.RuleFor(x => x.Note).MaximumLength(255);
        });
    }
}
public class SubmitAttendanceCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<SubmitAttendanceCommand, int>
{
    public async Task<int> Handle(SubmitAttendanceCommand request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        try
        {
            await context.ExecuteAttendanceSheetAsync(actor.Id, request.SessionId, async locked =>
            {
                actor = await CurrentActorResolver.GetRequiredAsync(context, user, locked);
                var session = await context.Sessions.AsNoTracking().SingleOrDefaultAsync(s => s.Id == request.SessionId, locked)
                    ?? throw new NotFoundException("Session", request.SessionId);
                if (actor.Role != UserRole.Admin && !(actor.Role == UserRole.Mentor && session.MentorId == actor.Id))
                    throw new ForbiddenAccessException("Only the assigned mentor may save this attendance sheet.");
                var roster = await AttendanceRoster.ForSession(context, session.Id, session.ClassId, session.SessionDate, session.StartTime)
                    .Select(s => s.Id).ToListAsync(locked);
                if (request.Marks.Count != roster.Count || !roster.ToHashSet().SetEquals(request.Marks.Select(m => m.StudentId)))
                    throw new ConflictException("The roster changed or has unmarked students. Review every student before saving.");
                var now = DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc);
                if (session.Status == SessionStatus.Cancelled)
                    throw new ConflictException("Attendance cannot be recorded for a cancelled session.");
                if (actor.Role != UserRole.Admin && !AttendanceWindow.IsOpen(session.SessionDate, session.StartTime, now))
                    throw new ConflictException("Attendance opens at session start and closes at midnight Vietnam time.");
                var records = await context.AttendanceRecords.Where(r => r.SessionId == session.Id).ToDictionaryAsync(r => r.StudentId, locked);
                // Validate the entire sheet before staging any change.
                foreach (var mark in request.Marks)
                {
                    records.TryGetValue(mark.StudentId, out var record);
                    var versionChanged = record is null
                        ? mark.ExpectedUpdatedAt.HasValue
                        : record.UpdatedAt != mark.ExpectedUpdatedAt;
                    var recordLocked = actor.Role != UserRole.Admin && record?.IsLocked == true;
                    if (versionChanged || recordLocked)
                        throw new ConflictException("Attendance was changed or locked. Refresh the roster before retrying.");
                }
                foreach (var mark in request.Marks)
                {
                    if (!records.TryGetValue(mark.StudentId, out var record))
                    {
                        record = new Helix.Domain.Entities.AttendanceRecord { SessionId = session.Id, StudentId = mark.StudentId };
                        context.AttendanceRecords.Add(record);
                    }
                    record.Status = mark.Status;
                    record.Note = string.IsNullOrWhiteSpace(mark.Note) ? null : mark.Note.Trim();
                    record.RecordedBy = actor.Id;
                    record.RecordedAt = new DateTimeOffset(now);
                }
                await context.SaveChangesAsync(locked);
            }, token);
            return request.Marks.Count;
        }
        catch (DbUpdateException exception)
        {
            context.DiscardTrackedChanges();
            throw new ConflictException("Attendance changed or could not be saved. Refresh the sheet before retrying.", exception);
        }
        catch
        {
            // Cancellation must also discard staged edits before propagating unchanged.
            context.DiscardTrackedChanges();
            throw;
        }
    }
}
