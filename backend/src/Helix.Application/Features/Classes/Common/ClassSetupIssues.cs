using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Classes.Common;

public enum ClassSetupIssueFilter { All, Mentor, Schedule, Period }

/// <summary>Read-side setup gaps, not a delivery-readiness guarantee. Draft preparation is separate.</summary>
public static class ClassSetupIssues
{
    public static IQueryable<Class> Operational(IQueryable<Class> classes) => classes.Where(c =>
        (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
        && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Active);

    public static IQueryable<Class> Filter(IQueryable<Class> classes, ClassSetupIssueFilter filter) => filter switch
    {
        ClassSetupIssueFilter.Mentor => classes.Where(c => c.MentorId == null),
        // ScheduleSlots is text-converted: collection Count cannot be translated to SQL.
        // Current writers normalize an empty collection to null; retain legacy schedule support.
        ClassSetupIssueFilter.Schedule => classes.Where(c => c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern)),
        ClassSetupIssueFilter.Period => classes.Where(c => c.StartDate == null || c.EndDate == null),
        _ => classes.Where(c => c.MentorId == null
            || (c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern))
            || c.StartDate == null || c.EndDate == null)
    };
}
