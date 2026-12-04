using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Users;

/// <summary>
/// Decides what a student import does with one email, shared by the Hope School and the Admin imports
/// so both classify rows the same way.
/// </summary>
internal static class ImportAccountClassifier
{
    /// <summary>The email belongs to staff or a representative and must never be enrolled as a student.</summary>
    public const string NotStudent = "NotStudent";

    /// <summary>
    /// Returns <see cref="ImportAccountStatus"/> New/Existing/AlreadyInClass/Inactive, or <see cref="NotStudent"/>.
    /// <paramref name="existingUser"/> is null when no account has the email.
    /// </summary>
    public static string Classify(User? existingUser, IReadOnlySet<long> activeStudentIdsInClass)
    {
        if (existingUser is null)
            return ImportAccountStatus.New;
        if (existingUser.Role != UserRole.Student)
            return NotStudent;
        if (existingUser.Status == UserStatus.Inactive)
            return ImportAccountStatus.Inactive;
        if (activeStudentIdsInClass.Contains(existingUser.Id))
            return ImportAccountStatus.AlreadyInClass;
        return ImportAccountStatus.Existing;
    }
}
