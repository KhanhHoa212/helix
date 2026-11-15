namespace Helix.Application.Features.HopeSchool.DTOs;

/// <summary>One student as Hope School sees them: contact, current classes and import history.</summary>
public sealed record HopeSchoolStudentDetailDto(
    long StudentId,
    string FullName,
    string Email,
    string? Phone,
    string AccountStatus,
    IReadOnlyList<HopeSchoolStudentPlacementDto> Placements,
    IReadOnlyList<HopeSchoolStudentImportDto> Imports,
    IReadOnlyList<HopeSchoolPastPlacementDto> PastPlacements);

/// <summary>A class the student left: transferred out (with the new class) or dropped.</summary>
public sealed record HopeSchoolPastPlacementDto(
    long ClassId,
    string ClassName,
    string CourseName,
    string ProgramName,
    DateTimeOffset EnrolledAt,
    DateTimeOffset? EndedAt,
    string Status,
    string? TransferredToClassName);

/// <summary>Every list row naming this student, newest first, with the coordinator's decision.</summary>
public sealed record HopeSchoolStudentImportDto(
    long BatchId,
    DateTimeOffset SubmittedAt,
    string? ClassName,
    string ReviewStatus,
    DateTimeOffset? ReviewedAt,
    string? RejectionReason);
