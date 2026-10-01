namespace Helix.Application.Features.Classes.DTOs;

public record AvailableMentorDto(
    long Id,
    string FullName,
    string Email,
    string? Phone,
    string? AvatarUrl,
    int AssignedClassesCount,
    bool IsAvailable = true,
    string? UnavailableReason = null
);
