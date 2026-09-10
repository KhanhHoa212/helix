namespace Helix.Application.Features.Auth.DTOs;

public record AuthUserDto(
    long Id,
    string Email,
    string FullName,
    string Role,
    string Status,
    string? AvatarUrl
);

public record AuthResult(
    string AccessToken,
    string RefreshToken,
    DateTimeOffset RefreshTokenExpiresAt,
    AuthUserDto User
);
