using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Commands.FinalizeAttendance;

public class FinalizeAttendanceCommandHandler(IApplicationDbContext context, IDateTimeService clock)
    : IRequestHandler<FinalizeAttendanceCommand, FinalizeAttendanceResult>
{
    public async Task<FinalizeAttendanceResult> Handle(FinalizeAttendanceCommand request, CancellationToken cancellationToken)
    {
        var localNow = SessionJoinWindow.LocalNow(clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var time = TimeOnly.FromDateTime(localNow);
        // Keyset batches also revisit older sessions after a worker restart or
        // schedule correction; a completed batch never starves later sessions.
        var ids = await context.Sessions.AsNoTracking()
            .Where(session => session.Id > request.AfterSessionId && session.Status != SessionStatus.Cancelled
                && (session.SessionDate < today || (session.SessionDate == today && session.EndTime <= time)))
            .OrderBy(session => session.Id).Select(session => session.Id).Take(20).ToListAsync(cancellationToken);
        var created = 0;
        foreach (var id in ids)
        {
            await context.ExecuteAttendanceFinalizationAsync(id, async token =>
            {
                var session = await context.Sessions.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, token);
                var now = DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc);
                if (session is null || session.Status == SessionStatus.Cancelled
                    || !SessionJoinWindow.HasEnded(session.SessionDate, session.EndTime, now)) return;
                var studentIds = await AttendanceRoster.ForSession(context, id, session.ClassId,
                        session.SessionDate, session.StartTime)
                    .Where(student => !context.AttendanceRecords.Any(record => record.SessionId == id && record.StudentId == student.Id))
                    .OrderBy(student => student.Id).Select(student => student.Id).ToArrayAsync(token);
                if (studentIds.Length > 0)
                    created += await context.InsertMissingAttendanceAsync(id, studentIds, new DateTimeOffset(now), token);
            }, cancellationToken);
        }
        return new FinalizeAttendanceResult(ids.LastOrDefault(), created);
    }
}
