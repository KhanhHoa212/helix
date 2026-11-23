using Helix.Domain.Enums;

namespace Helix.Application.Features.StudentImports.DTOs;

public record ImportBatchSummaryDto(
    long Id, string? FileName, ImportBatchStatus Status, int TotalRecords,
    long SubmittedById, string SubmittedByName, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    long? ReviewedById, string? ReviewedByName, DateTimeOffset? ReviewedAt, string? RejectionReason,
    long? ClassId = null, string? ClassName = null);
