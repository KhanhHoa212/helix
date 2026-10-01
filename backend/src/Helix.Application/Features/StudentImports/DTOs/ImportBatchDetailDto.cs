using Helix.Domain.Enums;

namespace Helix.Application.Features.StudentImports.DTOs;

public record ImportBatchDetailDto(
    long Id, string? FileName, ImportBatchStatus Status, int TotalRecords,
    long SubmittedById, string SubmittedByName, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    long? ReviewedById, string? ReviewedByName, DateTimeOffset? ReviewedAt, string? RejectionReason,
    IReadOnlyList<ImportBatchRowDto> Rows);

public record ImportBatchRowDto(
    long Id, int SourceRowNumber, string FullName, string Email, string? Phone, long? CreatedUserId);
