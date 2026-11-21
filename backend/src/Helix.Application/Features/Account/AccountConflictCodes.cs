namespace Helix.Application.Features.Account;

/// <summary>Stable error codes the profile page can react to.</summary>
public static class AccountConflictCodes
{
    public const string PasswordNotSet = "ACCOUNT_PASSWORD_NOT_SET";
    public const string PasswordAlreadySet = "ACCOUNT_PASSWORD_ALREADY_SET";
    public const string PasswordAttemptsLocked = "ACCOUNT_PASSWORD_ATTEMPTS_LOCKED";
    public const string InvalidAvatarImage = "ACCOUNT_AVATAR_INVALID";
    public const string AvatarTooLarge = "ACCOUNT_AVATAR_TOO_LARGE";
    public const string CurrentPasswordIncorrect = "ACCOUNT_CURRENT_PASSWORD_INCORRECT";
    public const string PasswordUnchanged = "ACCOUNT_PASSWORD_UNCHANGED";
    public const string NameManagedBySchool = "ACCOUNT_NAME_MANAGED_BY_SCHOOL";
}
