namespace Helix.Application.Features.HopeSchool.DTOs;

public sealed record HopeSchoolProgramLookupCourseDto(
    long Id,
    string Name);

public sealed record HopeSchoolProgramLookupDto(
    long Id,
    string Name,
    IReadOnlyList<HopeSchoolProgramLookupCourseDto> Courses);
