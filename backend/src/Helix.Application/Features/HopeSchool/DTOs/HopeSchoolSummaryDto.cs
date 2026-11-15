namespace Helix.Application.Features.HopeSchool.DTOs;

public record HopeSchoolSummaryDto(
    int TotalStudentsImported,
    int ActiveStudentsCount,
    int AwaitingReviewStudentsCount,
    int AssignedStudentsCount,
    int UnassignedStudentsCount,
    int TotalBatchesSubmitted,
    int PendingBatchesCount,
    int ApprovedBatchesCount,
    int RejectedBatchesCount,
    int TotalClassesCount = 0,
    // TotalBatchesSubmitted = Pending + Approved + Rejected + Cancelled.
    int CancelledBatchesCount = 0);
