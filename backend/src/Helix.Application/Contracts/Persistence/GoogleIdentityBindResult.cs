namespace Helix.Application.Contracts.Persistence;

/// <summary>Outcome of binding a Google subject to an account that had none.</summary>
public enum GoogleIdentityBindResult
{
    /// <summary>The account is now bound to the subject (by this request or a concurrent one with the same subject).</summary>
    Bound = 1,

    /// <summary>A concurrent sign-in bound a different Google subject first.</summary>
    AccountBoundToAnotherIdentity = 2,

    /// <summary>The subject is already bound to another account (uq_users_google_id).</summary>
    IdentityBoundToAnotherAccount = 3
}
