namespace Helix.Application.Features.HopeSchool.DTOs;

public sealed record HopeSchoolStudentPlacementDto(
    long ClassId,
    string ClassName,
    long CourseId,
    string CourseName,
    long ProgramId,
    string ProgramName,
    DateTimeOffset EnrolledAt);

public sealed record HopeSchoolStudentTrackingDto(
    long StudentId,
    string FullName,
    string Email,
    string? Phone,
    string AccountStatus,
    long? ImportBatchId,
    DateTimeOffset? ImportedAt,
    IReadOnlyList<HopeSchoolStudentPlacementDto> Placements);
