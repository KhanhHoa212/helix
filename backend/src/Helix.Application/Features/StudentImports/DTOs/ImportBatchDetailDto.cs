using Helix.Domain.Enums;

namespace Helix.Application.Features.StudentImports.DTOs;

public record ImportBatchDetailDto(
    long Id, string? FileName, ImportBatchStatus Status, int TotalRecords,
    long SubmittedById, string SubmittedByName, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    long? ReviewedById, string? ReviewedByName, DateTimeOffset? ReviewedAt, string? RejectionReason,
    long? ClassId, string? ClassName, int? ClassCapacity, int? ClassActiveCount,
    IReadOnlyList<ImportBatchRowDto> Rows,
    string? CourseName = null, string? ProgramName = null, ClassStatus? ClassStatus = null,
    DateOnly? ClassStartDate = null, DateOnly? ClassEndDate = null, string? MentorName = null,
    // Pending rows that would take a seat in the target class (rows already actively enrolled are skipped and take none).
    // Only filled while the batch is Pending.
    int? SeatsNeeded = null)
{
    public ImportBatchDetailDto(
        long id, string? fileName, ImportBatchStatus status, int totalRecords,
        long submittedById, string submittedByName, DateTimeOffset createdAt, DateTimeOffset updatedAt,
        long? reviewedById, string? reviewedByName, DateTimeOffset? reviewedAt, string? rejectionReason,
        IReadOnlyList<ImportBatchRowDto> rows)
        : this(id, fileName, status, totalRecords, submittedById, submittedByName, createdAt, updatedAt, reviewedById, reviewedByName, reviewedAt, rejectionReason, null, null, null, null, rows)
    {
    }
}

public record ImportBatchRowDto(
    long Id,
    int SourceRowNumber,
    string FullName,
    string Email,
    string? Phone,
    long? CreatedUserId,
    long? MatchedUserId = null,
    ImportRowReviewStatus ReviewStatus = ImportRowReviewStatus.Pending,
    long? ReviewedById = null,
    string? ReviewedByName = null,
    DateTimeOffset? ReviewedAt = null,
    string? RejectionReason = null,
    long? EnrollmentId = null,
    string? ExistingFullName = null,
    string? ExistingPhone = null,
    string? ExistingStatus = null,
    bool HasNameMismatch = false,
    bool HasPhoneMismatch = false);
