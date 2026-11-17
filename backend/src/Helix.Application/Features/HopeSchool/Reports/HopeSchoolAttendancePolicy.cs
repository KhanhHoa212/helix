namespace Helix.Application.Features.HopeSchool.Reports;

/// <summary>
/// Hope School absence rule: a student may miss at most 20% of the class's sessions.
/// The base is every non-cancelled session the student is expected at (held and still
/// scheduled), so a 10-session class allows 2 absences and the 3rd raises the warning
/// even early in the course. Only <c>Absent</c> counts; Late, Excused and not-yet-recorded
/// sessions do not.
/// </summary>
public static class HopeSchoolAttendancePolicy
{
    public const decimal MaxAbsenceShare = 0.20m;

    /// <summary>Whole absences allowed before the warning, e.g. 10 sessions → 2, 12 → 2.</summary>
    public static int AllowedAbsences(int expectedSessions) =>
        expectedSessions <= 0 ? 0 : (int)Math.Floor(expectedSessions * MaxAbsenceShare);

    public static AbsenceFigures Evaluate(int expectedSessions, int absences)
    {
        var allowed = AllowedAbsences(expectedSessions);
        return new AbsenceFigures(expectedSessions, absences, allowed, absences > allowed);
    }
}
