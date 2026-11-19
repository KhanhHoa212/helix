using Helix.Domain.Enums;

namespace Helix.Application.Features.Users.DTOs;

/// <summary>
/// Never exposes PasswordHash, GoogleId or internal tokens (BR-04).
/// </summary>
public record UserDto(
    long Id,
    string FullName,
    string Email,
    string? Phone,
    UserRole Role,
    UserStatus Status,
    string? AvatarUrl,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    // Whether a Google identity is bound to the account (the GoogleId itself is never exposed).
    bool GoogleLinked = false);
