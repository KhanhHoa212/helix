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
                "The account has no sign-in credential. Resend the activation email instead of activating it manually; if it is Inactive, set it back to Pending first.", UserConflictCodes.NoSignInCredential);
        }
    }

    /// <summary>
    /// Refuses a role change that would leave academic records pointing at an account that no
    /// longer has the role they require (see <see cref="EnsureNoActiveAcademicLinksAsync"/>).
    /// </summary>
    public static Task EnsureRoleChangeKeepsAcademicLinksAsync(
        IApplicationDbContext context,
        User user,
        UserRole newRole,
        CancellationToken cancellationToken) =>
        user.Role == newRole
            ? Task.CompletedTask
            : EnsureNoActiveAcademicLinksAsync(context, user, "change the role of", cancellationToken);

    /// <summary>
    /// Refuses moving an account into a status that cannot sign in (Pending/Inactive) while it
    /// still teaches or studies — the same records a role change would orphan.
    /// </summary>
    public static Task EnsureStatusChangeKeepsAcademicLinksAsync(
        IApplicationDbContext context,
        User user,
        UserStatus newStatus,
        CancellationToken cancellationToken) =>
        newStatus == UserStatus.Active || newStatus == user.Status
            ? Task.CompletedTask
            : EnsureNoActiveAcademicLinksAsync(
                context,
                user,
                newStatus == UserStatus.Inactive ? "deactivate" : "change the status of",
                cancellationToken);

    /// <summary>
    /// Throws when the account is a Mentor still assigned to an upcoming/in-progress class or an
    /// upcoming session, or a Student with an active enrollment. The admin must reassign,
    /// transfer or remove them first. Other roles carry no such link.
    /// </summary>
    private static async Task EnsureNoActiveAcademicLinksAsync(
        IApplicationDbContext context,
        User user,
        string action,
        CancellationToken cancellationToken)
    {
        if (user.Role == UserRole.Mentor)
        {
            var activeClasses = await context.Classes.AsNoTracking().CountAsync(
                c => c.MentorId == user.Id
                    && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress),
                cancellationToken);
            var upcomingSessions = await context.Sessions.AsNoTracking().CountAsync(
                s => s.MentorId == user.Id && s.Status == SessionStatus.Upcoming,
                cancellationToken);
            if (activeClasses > 0 || upcomingSessions > 0)
            {
                throw new ConflictException(
                    $"Cannot {action} a mentor who is still teaching: {activeClasses} active class(es) and {upcomingSessions} upcoming session(s). Assign another mentor to them first.", UserConflictCodes.MentorStillTeaching);
            }
        }
        else if (user.Role == UserRole.Student)
        {
            // A finished (Completed/Archived) class is history, not a seat the student still holds.
            var activeEnrollments = await context.Enrollments.AsNoTracking().CountAsync(
                e => e.StudentId == user.Id && e.Status == EnrollmentStatus.Active
                    && (e.Class.Status == ClassStatus.Upcoming || e.Class.Status == ClassStatus.InProgress),
                cancellationToken);
            if (activeEnrollments > 0)
            {
                throw new ConflictException(
                    $"Cannot {action} a student with {activeEnrollments} active class enrollment(s). Transfer or remove the student from those classes first.", UserConflictCodes.StudentStillEnrolled);
            }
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
            throw new ConflictException($"Cannot {action} the last active Admin account.", UserConflictCodes.LastActiveAdmin);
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
