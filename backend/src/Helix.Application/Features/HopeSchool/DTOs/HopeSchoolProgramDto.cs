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
    IReadOnlyList<HopeSchoolProgramCourseDto> Courses);

public record HopeSchoolProgramCourseDto(
    long Id,
    string Name,
    string Level,
    int ClassCount,
    int EnrolledStudents);
