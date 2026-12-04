using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Account.DTOs;

/// <summary>The signed-in user's own account, as shown on the profile page. Never carries hashes or tokens.</summary>
public sealed record AccountProfileDto(
    long Id,
    string Email,
    string FullName,
    string? Phone,
    UserRole Role,
    UserStatus Status,
    string? AvatarUrl,
    bool HasUploadedAvatar,
    bool HasPassword,
    bool IsGoogleLinked,
    bool CanEditFullName,
    DateTimeOffset CreatedAt,
    string? UiTheme = null,
    string? NavLayout = null)
{
    public static AccountProfileDto From(User user) => new(
        user.Id,
        user.Email,
        user.FullName,
        user.Phone,
        user.Role,
        user.Status,
        user.AvatarUrl,
        AccountAvatar.IsUploaded(user.AvatarUrl),
        !string.IsNullOrEmpty(user.PasswordHash),
        !string.IsNullOrEmpty(user.GoogleId),
        AccountRules.CanEditFullName(user.Role),
        user.CreatedAt,
        user.UiTheme,
        user.NavLayout);
}

/// <summary>UI appearance and navigation preferences persisted per user account.</summary>
public sealed record AccountPreferencesDto(string? UiTheme, string? NavLayout);

/// <summary>
/// A fresh session for the current device after every other session was ended
/// (password change/set, sign out of other devices). The controller puts the refresh token in the
/// HttpOnly cookie and returns only the access token.
/// </summary>
public sealed record AccountSessionRenewal(
    string AccessToken,
    string RefreshToken,
    DateTimeOffset RefreshTokenExpiresAt,
    int OtherSessionsEnded);
