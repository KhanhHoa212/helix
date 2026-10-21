namespace Helix.Application.Common.Security;

/// <summary>
/// Opt-in marker for commands recorded in the append-only audit trail (Module 7).
/// Default implementations keep adoption to a one-line interface addition —
/// override members to supply entity context. Values must be safe metadata only:
/// never request payloads, passwords, emails-as-secrets or tokens.
/// Naming convention for <see cref="AuditAction"/>: "&lt;Entity&gt;.&lt;Verb&gt;",
/// e.g. "User.Created", "User.StatusChanged".
/// </summary>
public interface IAuditableCommand
{
    string AuditAction => GetType().Name;

    string? AuditEntityType => null;

    string? AuditEntityId => null;

    string? AuditDetails => null;
}
