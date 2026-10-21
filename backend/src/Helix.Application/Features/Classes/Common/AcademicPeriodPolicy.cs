using Helix.Application.Common.Exceptions;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Classes.Common;

public enum AcademicTimeProgress { NotScheduled, BeforeStart, WithinPeriod, PeriodEnded }

/// <summary>Calendar progress is not a lifecycle transition or permission to change teaching history.</summary>
public static class AcademicPeriodPolicy
{
    public static AcademicTimeProgress Progress(DateOnly? start, DateOnly? end, DateTime utcNow)
    {
        if (!start.HasValue || !end.HasValue || end < start) return AcademicTimeProgress.NotScheduled;
        var (today, _) = AcademicDeliveryPolicy.LocalTime(utcNow);
        return today < start ? AcademicTimeProgress.BeforeStart
            : today > end ? AcademicTimeProgress.PeriodEnded : AcademicTimeProgress.WithinPeriod;
    }

    public static void RequirePeriod(DateOnly? start, DateOnly? end)
    {
        if (!start.HasValue || !end.HasValue || end < start)
            throw new ConflictException("Set both start and end dates, with the end date on or after the start date.");
    }

    public static bool IsWithinProgram(DateOnly? start, DateOnly? end, DateOnly? programStart, DateOnly? programEnd) =>
        start.HasValue && end.HasValue && programStart.HasValue && programEnd.HasValue
        && start <= end && programStart <= start && end <= programEnd;

    public static void RequireClassPeriod(Class item, DateOnly? start, DateOnly? end)
    {
        RequirePeriod(start, end);
        var program = item.Course.Program;
        if (!program.StartDate.HasValue || !program.EndDate.HasValue)
            throw new ConflictException("Set the parent program's start and end dates before configuring class delivery.");
        if (!IsWithinProgram(start, end, program.StartDate, program.EndDate))
            throw new ConflictException($"Class dates must be within the program period ({program.StartDate:dd/MM/yyyy}–{program.EndDate:dd/MM/yyyy}).");
    }
}
