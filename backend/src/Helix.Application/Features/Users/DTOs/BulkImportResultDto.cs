namespace Helix.Application.Features.Users.DTOs;

/// <summary>
/// Returned from the confirm-import endpoint after users are actually created.
/// </summary>
public record BulkImportResultDto(
    int CreatedCount,
    int SkippedCount,
    List<BulkImportCreatedUserDto> CreatedUsers);

public record BulkImportCreatedUserDto(long Id, string FullName, string Email);
