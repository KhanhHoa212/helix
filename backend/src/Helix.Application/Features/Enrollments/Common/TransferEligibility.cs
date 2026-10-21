using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Common;

public sealed class TransferClassState
{
    public long Id { get; init; }
    public long CourseId { get; init; }
    public short Capacity { get; init; }
    public ClassStatus Status { get; init; }
    public CourseStatus CourseStatus { get; init; }
    public ProgramStatus ProgramStatus { get; init; }
    public bool SessionStarted { get; init; }
    public bool HasAttendance { get; init; }
}

/// <summary>One read model for candidate discovery and the locked transfer command.</summary>
public static class TransferEligibility
{
    public static IQueryable<TransferClassState> States(IApplicationDbContext context, DateTime utcNow)
    {
        var (today, time) = AcademicDeliveryPolicy.LocalTime(utcNow);
        return context.Classes.AsNoTracking().Select(c => new TransferClassState
        {
            Id = c.Id,
            CourseId = c.CourseId,
            Capacity = c.Capacity,
            Status = c.Status,
            CourseStatus = c.Course.Status,
            ProgramStatus = c.Course.Program.Status,
            SessionStarted = context.Sessions.Any(s => s.ClassId == c.Id &&
                (s.Status == SessionStatus.Done || s.Status != SessionStatus.Cancelled &&
                    (s.SessionDate < today || s.SessionDate == today && s.StartTime <= time))),
            HasAttendance = context.Sessions.Any(s => s.ClassId == c.Id && s.AttendanceRecords.Any())
        });
    }

    public static IQueryable<TransferClassState> Available(IQueryable<TransferClassState> states) =>
        states.Where(c => c.Status == ClassStatus.Upcoming
            && c.CourseStatus == CourseStatus.Active
            && (c.ProgramStatus == ProgramStatus.Draft || c.ProgramStatus == ProgramStatus.Active)
            && !c.SessionStarted && !c.HasAttendance);

    public static void RequireAvailable(TransferClassState state)
    {
        AcademicDeliveryPolicy.RequireOpenCourse(state.CourseStatus, state.ProgramStatus);
        if (state.Status is ClassStatus.Completed or ClassStatus.Archived)
            throw new ConflictException("Transfers are unavailable for completed or archived classes.");
        if (AcademicDeliveryPolicy.HasDeliveryStarted(state.Status, state.SessionStarted, state.HasAttendance))
            throw new ConflictException("Class delivery has already started. Students can only transfer before teaching begins in both classes.");
    }
}
