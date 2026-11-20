using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Users;

/// <summary>
/// Shared guards for admin user operations: prevents self-lockout and
/// removing the last active Admin account.
/// </summary>
internal static class UserAdminGuards
{
    public static bool IsSelf(ICurrentUserService currentUser, long targetId) =>
        long.TryParse(currentUser.UserId, out var currentId) && currentId == targetId;

    public static void EnsureCanActivate(User user, UserStatus targetStatus)
    {
        if (targetStatus == UserStatus.Active
            && string.IsNullOrWhiteSpace(user.PasswordHash)
            && string.IsNullOrWhiteSpace(user.GoogleId))
        {
            throw new ConflictException(
                "The account has no sign-in credential. Resend the activation email instead of activating it manually; if it is Inactive, set it back to Pending first.");
        }
    }

    /// <summary>
    /// Whether moving an account from (<paramref name="role"/>, <paramref name="status"/>) to
    /// (<paramref name="newRole"/>, <paramref name="newStatus"/>) removes one active Admin.
    /// </summary>
    public static bool RemovesActiveAdmin(UserRole role, UserStatus status, UserRole newRole, UserStatus newStatus) =>
        role == UserRole.Admin && status == UserStatus.Active
        && (newRole != UserRole.Admin || newStatus != UserStatus.Active);

    /// <summary>
    /// Saves an admin change. When it removes an active Admin (<paramref name="removingAction"/> set), the
    /// "another active Admin remains" check, the <paramref name="beforeSave"/> side effects (session
    /// revocation) and the save run in one transaction holding the admin-roster lock (ADMIN-01): two
    /// concurrent requests (A deactivates B while B deactivates A) are serialized, the second one sees the
    /// first one's result and is refused, and a failed save rolls the side effects back.
    /// </summary>
    public static async Task SaveWithAdminRosterGuardAsync(
        IApplicationDbContext context,
        long targetId,
        string? removingAction,
        Func<CancellationToken, Task>? beforeSave,
        CancellationToken cancellationToken)
    {
        if (removingAction is null)
        {
            if (beforeSave is not null) await beforeSave(cancellationToken);
            await context.SaveChangesAsync(cancellationToken);
            return;
        }

        await context.ExecuteWithAdminRosterLockAsync(async token =>
        {
            await EnsureAnotherActiveAdminExistsAsync(context, targetId, removingAction, token);
            if (beforeSave is not null) await beforeSave(token);
            await context.SaveChangesAsync(token);
        }, cancellationToken);
    }

    public static async Task EnsureAnotherActiveAdminExistsAsync(
        IApplicationDbContext context,
        long excludedId,
        string action,
        CancellationToken cancellationToken)
    {
        var anotherActiveAdminExists = await context.Users.AnyAsync(
            u => u.Id != excludedId && u.Role == UserRole.Admin && u.Status == UserStatus.Active,
            cancellationToken);

        if (!anotherActiveAdminExists)
        {
            throw new ConflictException($"Cannot {action} the last active Admin account.");
        }
    }

    private static readonly System.Text.RegularExpressions.Regex PhoneRegex = new(
        @"^(?:(?:\+84|0)(?:3[2-9]|5[2689]|7[06-9]|8[1-9]|9[0-9])\d{7}|\+?[1-9]\d{8,14})$",
        System.Text.RegularExpressions.RegexOptions.Compiled);

    public static bool IsValidPhoneNumber(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return true;
        var cleanPhone = phone.Replace(" ", "").Replace("-", "").Replace(".", "").Replace("(", "").Replace(")", "");
        return PhoneRegex.IsMatch(cleanPhone);
    }
}
