namespace Helix.Application.Features.Assignments.DTOs;

public record AssignmentOptionDto(long Id, string Name);

public record AssignmentOptionsDto(
    IReadOnlyCollection<AssignmentOptionDto> Classes,
    IReadOnlyCollection<AssignmentOptionDto> SkillAreas);
