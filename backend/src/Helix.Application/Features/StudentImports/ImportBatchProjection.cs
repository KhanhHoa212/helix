using System.Linq.Expressions;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.StudentImports;

internal static class ImportBatchProjection
{
    public static readonly Expression<Func<ImportBatch, ImportBatchSummaryDto>> Summary = batch =>
        new ImportBatchSummaryDto(
            batch.Id, batch.FileName, batch.Status, batch.TotalRecords,
            batch.SubmittedById, batch.SubmittedBy.FullName, batch.CreatedAt, batch.UpdatedAt,
            batch.ReviewedById, batch.ReviewedBy == null ? null : batch.ReviewedBy.FullName,
            batch.ReviewedAt, batch.RejectionReason,
            batch.ClassId, batch.Class == null ? null : batch.Class.Name);

    public static readonly Expression<Func<ImportBatch, ImportBatchDetailDto>> Detail = batch =>
        new ImportBatchDetailDto(
            batch.Id, batch.FileName, batch.Status, batch.TotalRecords,
            batch.SubmittedById, batch.SubmittedBy.FullName, batch.CreatedAt, batch.UpdatedAt,
            batch.ReviewedById, batch.ReviewedBy == null ? null : batch.ReviewedBy.FullName,
            batch.ReviewedAt, batch.RejectionReason,
            batch.ClassId,
            batch.Class == null ? null : batch.Class.Name,
            batch.Class == null ? null : (int)batch.Class.Capacity,
            batch.Class == null ? null : batch.Class.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
            batch.Rows.OrderBy(row => row.SourceRowNumber).ThenBy(row => row.Id)
                .Select(row => new ImportBatchRowDto(
                    row.Id,
                    row.SourceRowNumber,
                    row.FullName,
                    row.Email,
                    row.Phone,
                    row.CreatedUserId,
                    row.MatchedUserId,
                    row.ReviewStatus,
                    row.ReviewedById,
                    row.ReviewedBy == null ? null : row.ReviewedBy.FullName,
                    row.ReviewedAt,
                    row.RejectionReason,
                    row.EnrollmentId,
                    row.MatchedUser == null ? null : row.MatchedUser.FullName,
                    row.MatchedUser == null ? null : row.MatchedUser.Phone,
                    row.MatchedUser == null ? null : row.MatchedUser.Status.ToString(),
                    row.MatchedUser != null && !string.Equals(row.FullName, row.MatchedUser.FullName, StringComparison.Ordinal),
                    row.MatchedUser != null && !string.IsNullOrWhiteSpace(row.Phone) && !string.Equals(row.Phone, row.MatchedUser.Phone, StringComparison.Ordinal)
                )).ToList(),
            batch.Class == null ? null : batch.Class.Course.Name,
            batch.Class == null ? null : batch.Class.Course.Program.Name,
            batch.Class == null ? (ClassStatus?)null : batch.Class.Status,
            batch.Class == null ? (DateOnly?)null : batch.Class.StartDate,
            batch.Class == null ? (DateOnly?)null : batch.Class.EndDate,
            batch.Class == null || batch.Class.Mentor == null ? null : batch.Class.Mentor.FullName,
            // Same rule as the review handler: a pending row whose student already has an Active
            // enrollment in the class is skipped on approval and takes no seat.
            batch.Status == ImportBatchStatus.Pending && batch.Class != null
                ? batch.Rows.Count(row => row.ReviewStatus == ImportRowReviewStatus.Pending
                    && !batch.Class.Enrollments.Any(e => e.Status == EnrollmentStatus.Active
                        && e.StudentId == (row.CreatedUserId ?? row.MatchedUserId)))
                : (int?)null);

    public static ImportBatchDetailDto ToDetail(ImportBatch batch, string? reviewerName = null, Class? targetClass = null)
    {
        var reviewerFullName = reviewerName ?? batch.ReviewedBy?.FullName;
        var className = targetClass?.Name ?? batch.Class?.Name;
        var capacity = targetClass != null ? (int)targetClass.Capacity : (batch.Class != null ? (int)batch.Class.Capacity : (int?)null);
        var activeEnrollmentCount = targetClass != null
            ? targetClass.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)
            : (batch.Class != null ? batch.Class.Enrollments.Count(e => e.Status == EnrollmentStatus.Active) : (int?)null);

        var detailClass = targetClass ?? batch.Class;
        int? seatsNeeded = null;
        if (detailClass != null && batch.Status == ImportBatchStatus.Pending)
        {
            var activeStudentIds = detailClass.Enrollments
                .Where(e => e.Status == EnrollmentStatus.Active)
                .Select(e => e.StudentId)
                .ToHashSet();
            seatsNeeded = batch.Rows.Count(row =>
            {
                var rowUserId = row.CreatedUserId ?? row.MatchedUserId;
                return row.ReviewStatus == ImportRowReviewStatus.Pending
                    && !(rowUserId.HasValue && activeStudentIds.Contains(rowUserId.Value));
            });
        }

        var rows = batch.Rows.OrderBy(row => row.SourceRowNumber).ThenBy(row => row.Id)
            .Select(row => new ImportBatchRowDto(
                row.Id,
                row.SourceRowNumber,
                row.FullName,
                row.Email,
                row.Phone,
                row.CreatedUserId,
                row.MatchedUserId,
                row.ReviewStatus,
                row.ReviewedById,
                row.ReviewedById == null ? null : (row.ReviewedBy?.FullName ?? reviewerFullName),
                row.ReviewedAt,
                row.RejectionReason,
                row.EnrollmentId ?? row.Enrollment?.Id,
                row.MatchedUser?.FullName,
                row.MatchedUser?.Phone,
                row.MatchedUser == null ? null : row.MatchedUser.Status.ToString(),
                row.MatchedUser != null && !string.Equals(row.FullName, row.MatchedUser.FullName, StringComparison.Ordinal),
                row.MatchedUser != null && !string.IsNullOrWhiteSpace(row.Phone) && !string.Equals(row.Phone, row.MatchedUser.Phone, StringComparison.Ordinal)
            )).ToList();

        return new ImportBatchDetailDto(
            batch.Id,
            batch.FileName,
            batch.Status,
            batch.TotalRecords,
            batch.SubmittedById,
            batch.SubmittedBy?.FullName ?? string.Empty,
            batch.CreatedAt,
            batch.UpdatedAt,
            batch.ReviewedById,
            batch.ReviewedById == null ? null : reviewerFullName,
            batch.ReviewedAt,
            batch.RejectionReason,
            batch.ClassId ?? targetClass?.Id,
            className,
            capacity,
            activeEnrollmentCount,
            rows,
            detailClass?.Course?.Name,
            detailClass?.Course?.Program?.Name,
            detailClass?.Status,
            detailClass?.StartDate,
            detailClass?.EndDate,
            detailClass?.Mentor?.FullName,
            seatsNeeded);
    }
}
