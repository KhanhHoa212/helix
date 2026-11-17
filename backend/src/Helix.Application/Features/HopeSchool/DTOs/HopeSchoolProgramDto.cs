namespace Helix.Application.Features.HopeSchool.DTOs;

public record HopeSchoolProgramDto(
    long Id,
    string Name,
    string? Description,
    string Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    int CourseCount,
    int ClassCount,
    int HopeSchoolStudentsEnrolled,
    IReadOnlyList<HopeSchoolProgramCourseDto> Courses,
    // Optional external resource a coordinator attached to the program.
    string? HopeSchoolLink = null);

public record HopeSchoolProgramCourseDto(
    long Id,
    string Name,
    string Level,
    int ClassCount,
    int EnrolledStudents,
    IReadOnlyList<HopeSchoolProgramClassDto> Classes);

/// <summary>
/// A class as Hope School sees it: dates, free seats and how many Hope students it holds.
/// Archived classes are not listed (or counted).
/// </summary>
public record HopeSchoolProgramClassDto(
    long Id,
    string Name,
    string Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    int Capacity,
    int ActiveEnrollments,
    int HopeStudents);
