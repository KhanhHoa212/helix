using Helix.Domain.Enums;

namespace Helix.Application.Features.Classes.DTOs;

/// <summary>
/// A class available for student admission. <see cref="Code"/> is a stable
/// display code derived from the identity because the classes table does not
/// persist a separate code column.
/// </summary>
public sealed record ClassLookupClassDto(
    long Id,
    string Name,
    string Code,
    short Capacity,
    int EnrolledCount,
    ClassStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate);

public sealed record ClassLookupCourseDto(
    long Id,
    string Name,
    IReadOnlyList<ClassLookupClassDto> Classes);

public sealed record ClassLookupProgramDto(
    long Id,
    string Name,
    IReadOnlyList<ClassLookupCourseDto> Courses,
    ProgramStatus Status);
