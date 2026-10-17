using Helix.Domain.Enums;

namespace Helix.Application.Features.Enrollments.DTOs;

/// <summary>
/// Evidence follows this student's retained enrollment intervals, not the whole class denominator.
/// AverageScore is the mean percentage (0-100) of current grades on valid returned submissions only.
/// TotalClassAssignmentsCount includes eligible published work not yet due; only overdue unsubmitted work is missing.
/// UnrecordedSessionsCount includes legacy records without an auditable attendance decision.
/// </summary>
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
    string? TransferredToClassName,
    int AttendedSessionsCount = 0,
    int TotalRecordedSessionsCount = 0,
    int SubmittedAssignmentsCount = 0,
    int TotalClassAssignmentsCount = 0,
    decimal? AverageScore = null,
    int UnrecordedSessionsCount = 0,
    int LegacyAttendanceRecordsCount = 0,
    int MissingAssignmentsCount = 0,
    int UpcomingAssignmentsCount = 0,
    int ReturnedAssignmentsCount = 0
);
