namespace Helix.Application.Features.Auth.DTOs;

public record AuthUserDto(
    long Id,
    string Email,
    string FullName,
    string Role,
    string Status,
    string? AvatarUrl,
    // Students only: whether the account already owns its pond dolphin, so the app can open a student page at once
    // instead of waiting for the pond before deciding whether to show the adoption step. Null for other roles.
    bool? HasDolphin = null,
    string? UiTheme = null,
    string? NavLayout = null
);

public record AuthResult(
    string AccessToken,
    string RefreshToken,
    DateTimeOffset RefreshTokenExpiresAt,
    AuthUserDto User
);

internal static class AuthUserDolphin
{
    /// <summary>One cheap existence check for students; null for other roles or when the dolphin table is unavailable.</summary>
    internal static async Task<bool?> HasDolphinAsync(Helix.Application.Contracts.Persistence.IApplicationDbContext context,
        Helix.Domain.Entities.User user, CancellationToken ct)
    {
        if (user.Role != Helix.Domain.Enums.UserRole.Student || context.StudentDolphins is null) return null;
        return await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.AnyAsync(
            context.StudentDolphins, d => d.StudentId == user.Id, ct);
    }
}
