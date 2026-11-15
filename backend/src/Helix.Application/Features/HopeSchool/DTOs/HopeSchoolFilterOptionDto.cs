namespace Helix.Application.Features.HopeSchool.DTOs;

public sealed record HopeSchoolFilterCourseDto(long Id, string Name);

/// <summary>
/// Program/course choices for the student-tracking filters. Unlike the import lookup
/// (published programs with open classes only), this also lists Completed programs so
/// students placed in them can still be found. Draft and Archived programs are never shared.
/// </summary>
public sealed record HopeSchoolFilterProgramDto(
    long Id,
    string Name,
    string Status,
    IReadOnlyList<HopeSchoolFilterCourseDto> Courses);
