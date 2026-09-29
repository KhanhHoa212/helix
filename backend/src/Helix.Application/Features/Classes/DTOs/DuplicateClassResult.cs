namespace Helix.Application.Features.Classes.DTOs;

public record DuplicateClassResult(
    long CreatedClassId,
    string CreatedName,
    long TargetCourseId,
    bool WeeklyScheduleCopied,
    int AssignmentsCopiedCount,
    int MaterialsCopiedCount
);
