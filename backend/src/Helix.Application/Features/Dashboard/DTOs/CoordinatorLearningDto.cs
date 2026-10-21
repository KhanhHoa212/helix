using Helix.Application.Common.Responses;

namespace Helix.Application.Features.Dashboard.DTOs;

public record AttendanceCountsDto(int Present, int Late, int Absent, int Excused, int Unrecorded);
public record AssignmentCountsDto(int Missing, int AwaitingGrade, int Unreleased, int Returned);
public record LearningWeekDto(DateOnly WeekStart, AttendanceCountsDto Attendance, AssignmentCountsDto Assignments);
public record ClassLearningDto(long ClassId, string Name, string CourseName, string ProgramName,
    AttendanceCountsDto Attendance, AssignmentCountsDto Assignments);
public record MentorGradingQueueDto(long? MentorId, string Name, int AwaitingGrade, int Unreleased);
public record CoordinatorLearningDto(DateTime AsOfUtc, DateOnly FromDate, DateOnly ToDate,
    AttendanceCountsDto Attendance, AssignmentCountsDto Assignments, List<LearningWeekDto> Trend,
    PagedResponse<ClassLearningDto> Classes, int AwaitingGrade, int Unreleased,
    List<MentorGradingQueueDto> MentorQueue, string EligibilityNote);
public record StudentLearningEvidenceDto(long StudentId, string Name, long ClassId, string ClassName,
    string CourseName, string ProgramName, AttendanceCountsDto Attendance, AssignmentCountsDto Assignments);
public record CoordinatorStudentEvidenceDto(DateTime AsOfUtc, DateOnly FromDate, DateOnly ToDate,
    PagedResponse<StudentLearningEvidenceDto> Students, string EligibilityNote);
