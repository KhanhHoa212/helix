namespace Helix.Application.Features.Dashboard.DTOs;

public record MonitoringContextDto(string Mode, DateTime EvaluatedAtUtc, DateOnly? FromDate, DateOnly? ToDate,
    long? ProgramId, long? CourseId, long? ClassId, string TimeZone, string RulesVersion, bool IncludesCurrentDay)
{
    public string Audience { get; init; } = "Coordinator";
    public string[] Limitations { get; init; } = ["ENROLLMENT_HISTORY_RETAINED_ONLY", "CURRENT_PUBLICATION_STATE"];
}
public record MonitoringStudentSummaryDto(int UniqueStudents, int StudentClassRows, int RecordedAbsences,
    int MissingAssignments, int UnrecordedAttendance, int StudentsWithEvidence, int StudentsWithoutEvidence);
