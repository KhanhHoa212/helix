namespace Helix.Application.Features.Programs.DTOs;

public record DuplicateProgramResult(
    long CreatedProgramId,
    string CreatedName,
    int CoursesCreatedCount,
    int ClassesCreatedCount,
    int WeeklySchedulesCopiedCount,
    int AssignmentsCopiedCount,
    int MaterialsCopiedCount
);
