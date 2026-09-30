namespace Helix.Application.Features.Enrollments.DTOs;

public record BatchEnrollmentResultDto(
    long BatchId,
    long ClassId,
    string ClassName,
    int EnrolledCount,
    int AlreadyEnrolledCount,
    int TotalActiveInClass,
    int ClassCapacity
);
