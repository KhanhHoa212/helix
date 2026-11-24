namespace Helix.Application.Features.Users;

/// <summary>
/// Stable codes for the 409 responses of admin user management. The English message stays
/// for logs and API clients; the frontend localizes by code (admin:userErrors.*).
/// </summary>
public static class UserConflictCodes
{
    public const string EmailExists = "USER_EMAIL_EXISTS";
    public const string SelfRoleChange = "USER_SELF_ROLE_CHANGE";
    public const string SelfStatusChange = "USER_SELF_STATUS_CHANGE";
    public const string LastActiveAdmin = "USER_LAST_ACTIVE_ADMIN";
    public const string NoSignInCredential = "USER_NO_SIGN_IN_CREDENTIAL";
    public const string MentorStillTeaching = "USER_MENTOR_STILL_TEACHING";
    public const string StudentStillEnrolled = "USER_STUDENT_STILL_ENROLLED";
    public const string ActivationNotPending = "USER_ACTIVATION_NOT_PENDING";
    public const string ActivationRecentlySent = "USER_ACTIVATION_RECENTLY_SENT";
    public const string Changed = "USER_CHANGED";
    public const string ActivationImportUnreviewed = "USER_ACTIVATION_IMPORT_UNREVIEWED";
}
