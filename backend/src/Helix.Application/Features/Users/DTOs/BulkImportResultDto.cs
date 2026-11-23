namespace Helix.Application.Features.Users.DTOs;

/// <summary>
/// Returned from the confirm-import endpoint after users are actually created.
/// Class fields are populated only when the import targeted a class.
/// <see cref="EnrolledCount"/> is the class's total active enrollment after the
/// import completes, not the number of students added by this batch.
/// </summary>
public record BulkImportResultDto(
    int CreatedCount,
    int SkippedCount,
    List<BulkImportCreatedUserDto> CreatedUsers,
    long? ClassId = null,
    string? ClassName = null,
    int? EnrolledCount = null,
    short? ClassCapacity = null);

public record BulkImportCreatedUserDto(long Id, string FullName, string Email);
