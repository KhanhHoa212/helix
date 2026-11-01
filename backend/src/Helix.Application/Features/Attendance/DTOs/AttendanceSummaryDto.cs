using Helix.Application.Common.Responses;

namespace Helix.Application.Features.Attendance.DTOs;

public sealed record CourseAttendancePolicyDto(long CourseId, string CourseName, int? MaxAbsences,
    DateTimeOffset? UpdatedAt);

public sealed record StudentAttendanceSummaryDto(long StudentId, string StudentName, int PresentCount,
    int AbsentCount, int UnrecordedCount, int LegacyCount, int EligibleCount, string Warning)
{
    public int NeedsReviewCount { get; init; }
}

public sealed record ClassAttendanceSummaryDto(long ClassId, string ClassName, CourseAttendancePolicyDto Policy,
    PagedResponse<StudentAttendanceSummaryDto> Students);
