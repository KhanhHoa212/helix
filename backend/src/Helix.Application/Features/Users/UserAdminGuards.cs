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
