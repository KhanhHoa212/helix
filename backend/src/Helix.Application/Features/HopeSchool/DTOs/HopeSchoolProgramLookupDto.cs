using Helix.Domain.Enums;

namespace Helix.Application.Features.HopeSchool.DTOs;

public sealed record HopeSchoolProgramLookupClassDto(
    long Id,
    string Name,
    short Capacity,
    int ActiveEnrollmentsCount,
    ClassStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate);

public sealed record HopeSchoolProgramLookupCourseDto(
    long Id,
    string Name,
    IReadOnlyList<HopeSchoolProgramLookupClassDto> Classes);

public sealed record HopeSchoolProgramLookupDto(
    long Id,
    string Name,
    IReadOnlyList<HopeSchoolProgramLookupCourseDto> Courses);
