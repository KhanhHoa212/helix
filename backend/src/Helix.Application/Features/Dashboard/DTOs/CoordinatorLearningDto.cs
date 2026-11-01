using Helix.Application.Common.Responses;

namespace Helix.Application.Features.Dashboard.DTOs;

public record AttendanceCountsDto(int Present, int Late, int Absent, int Excused, int Unrecorded, int UnattributedRecords = 0, int LegacyRecords = 0, int NeedsReviewRecords = 0)
{
    public string DataState => Present + Late + Absent + Excused + Unrecorded == 0 ? "NoOpportunities" : Present + Late + Absent + Excused == 0 ? "Unrecorded" : Unrecorded > 0 ? "Partial" : "Available";
}
public record AssignmentCountsDto(int Missing, int AwaitingGrade, int Unreleased, int Returned)
{
    public string DataState => Missing + AwaitingGrade + Unreleased + Returned == 0 ? "NoOpportunities" : "Available";
}
public record LearningWeekDto(DateOnly WeekStart, AttendanceCountsDto Attendance, AssignmentCountsDto Assignments);
public record ClassLearningDto(long ClassId, string Name, string CourseName, string ProgramName,
    AttendanceCountsDto Attendance, AssignmentCountsDto Assignments, string? CurrentMentorName = null)
{
    public int EnrollmentSeats { get; init; }
    public int Capacity { get; init; }
    public int AttentionStudents { get; init; }
}
public record MentorGradingQueueDto(long? MentorId, string Name, int AwaitingGrade, int Unreleased);
public record CoordinatorLearningDto(DateTime AsOfUtc, DateOnly FromDate, DateOnly ToDate,
    AttendanceCountsDto Attendance, AssignmentCountsDto Assignments, List<LearningWeekDto> Trend,
    PagedResponse<ClassLearningDto> Classes, int AwaitingGrade, int Unreleased,
    List<MentorGradingQueueDto> MentorQueue, string EligibilityNote)
{
    public MonitoringDashboardDto? Dashboard { get; init; }
    public MonitoringContextDto? QueueContext { get; init; }
    public bool QueueAvailable { get; init; } = true;
    // Counts before the problem filter; grain is classes or student-class enrollments.
    public Dictionary<string, int> AttentionCounts { get; init; } = [];
    public MonitoringContextDto? Context { get; init; }
}
public record StudentLearningEvidenceDto(long StudentId, string Name, long ClassId, string ClassName,
    string CourseName, string ProgramName, AttendanceCountsDto Attendance, AssignmentCountsDto Assignments, bool HasEvidence = true)
{
    public int LowResults { get; init; }
}
public record CoordinatorStudentEvidenceDto(DateTime AsOfUtc, DateOnly FromDate, DateOnly ToDate,
    PagedResponse<StudentLearningEvidenceDto> Students, string EligibilityNote)
{
    public MonitoringStudentSummaryDto? Summary { get; init; }
    // Counts before the problem filter; grain is classes or student-class enrollments.
    public Dictionary<string, int> AttentionCounts { get; init; } = [];
    public MonitoringContextDto? Context { get; init; }
}
