namespace Helix.Application.Features.HopeSchool.DTOs;

public record HopeSchoolStudentTrackingDto(
    long StudentId,
    string FullName,
    string Email,
    string? Phone,
    string AccountStatus,
    long ImportBatchId,
    DateTimeOffset ImportedAt,
    long? AssignedClassId,
    string? ClassName,
    long? CourseId,
    string? CourseName,
    long? ProgramId,
    string? ProgramName,
    DateTimeOffset? EnrolledAt);
