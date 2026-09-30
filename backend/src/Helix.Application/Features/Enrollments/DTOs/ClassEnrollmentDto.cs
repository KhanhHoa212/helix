using Helix.Domain.Enums;

namespace Helix.Application.Features.Enrollments.DTOs;

public record ClassEnrollmentDto(
    long Id,
    long StudentId,
    string StudentName,
    string StudentEmail,
    string? StudentPhone,
    UserStatus StudentStatus,
    long ClassId,
    string ClassName,
    EnrollmentStatus Status,
    DateTimeOffset EnrolledAt,
    DateTimeOffset? UnenrolledAt,
    long? TransferredToClassId,
    string? TransferredToClassName
);
