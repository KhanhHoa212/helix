namespace Helix.Application.Features.Users.DTOs;

/// <summary>
/// Returned from the confirm-import endpoint after users are actually created.
/// Class fields are populated only when the import targeted a class.
/// <see cref="EnrolledCount"/> is the class's total active enrollment after the
/// import completes, not the number of students added by this batch.
/// <see cref="CreatedCount"/> counts NEW accounts only; <see cref="EnrolledExistingCount"/> counts existing
/// student accounts enrolled into the class, and <see cref="SkippedCount"/> counts rows that were skipped
/// (already in the class, or an inactive account).
/// </summary>
public record BulkImportResultDto(
    int CreatedCount,
    int SkippedCount,
    List<BulkImportCreatedUserDto> CreatedUsers,
    long? ClassId = null,
    string? ClassName = null,
    int? EnrolledCount = null,
    short? ClassCapacity = null,
    int EnrolledExistingCount = 0);

public record BulkImportCreatedUserDto(long Id, string FullName, string Email);
