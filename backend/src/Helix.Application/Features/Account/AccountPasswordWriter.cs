using FluentValidation;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using Helix.Application.Features.Auth.Common;
using Helix.Application.Features.Notifications;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Account;

public static class AccountPasswordRules
{
    /// <summary>Same rules as activation and password reset.</summary>
    public static IRuleBuilderOptions<T, string> ValidNewPassword<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Password is required.")
            .MinimumLength(8).WithMessage("Password must be at least 8 characters.")
            .MaximumLength(100).WithMessage("Password must not exceed 100 characters.")
            .WithinBcryptLimit();
}

/// <summary>
/// Stores a new password chosen by the signed-in owner, ends every other session and queues a
/// security email, all in one transaction. The current device gets a fresh session.
/// </summary>
internal static class AccountPasswordWriter
{
    public static async Task<AccountSessionRenewal> ApplyAsync(
        IApplicationDbContext context,
        IIdentityService identityService,
        ITokenService tokenService,
        User user,
        string newPassword,
        bool firstPassword,
        string? currentRefreshToken,
        string? ipAddress,
        string? userAgent,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        INotificationRealtimeService? realtime = null,
        ILogger? logger = null)
    {
        var passwordHash = identityService.HashPassword(newPassword);
        AccountSessionRenewal? renewal = null;

        await context.ExecuteInTransactionAsync(async token =>
        {
            user.PasswordHash = passwordHash;
            user.FailedLoginAttempts = 0;
            user.LockoutEnd = null;
            // A pending reset link must not outlive the password it was meant to replace.
            user.PasswordResetToken = null;
            user.PasswordResetTokenExpiresAt = null;
            await context.SaveChangesAsync(token);

            var (subject, body) = EmailTemplates.PasswordChanged(user.FullName, user.Email, now, firstPassword);
            context.OutboxEmailJobs.Add(new OutboxEmailJob
            {
                ToEmail = user.Email,
                Subject = subject,
                Body = body,
                ExpiresAt = now.AddDays(1),
                Status = OutboxEmailStatus.Pending,
                CreatedAt = now,
                UpdatedAt = now
            });

            renewal = await AccountSessionRenewer.EndAllAndRenewAsync(
                context, tokenService, user, currentRefreshToken, ipAddress, userAgent, now, token);
        }, cancellationToken);

        // After the commit: the other devices' sessions are gone, tell them to re-check.
        await SessionRevocationNotifier.TryNotifyAsync(realtime, user.Id, logger);

        return renewal!;
    }
}
