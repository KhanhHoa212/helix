namespace Helix.Application.Features.Courses.DTOs;

public record DuplicateCourseResult(
    long CreatedCourseId,
    string CreatedName,
    long TargetProgramId,
    int ClassesCreatedCount,
    int WeeklySchedulesCopiedCount,
    int AssignmentsCopiedCount,
    int MaterialsCopiedCount
);
