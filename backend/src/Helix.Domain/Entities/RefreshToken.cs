namespace Helix.Domain.Entities;

/// <summary>
/// JWT refresh token for session management.
/// Supports token rotation, revocation tracking and multi-device session audit.
/// Maps to DB table: refresh_tokens
/// </summary>
public class RefreshToken
{
    public long Id { get; set; }

    public long UserId { get; set; }

    /// <summary>
    /// SHA-256 hash (lowercase hex) of the refresh token — never the plaintext.
    /// Clients hold the plaintext; lookups hash it first via <c>ITokenService.HashRefreshToken</c>.
    /// </summary>
    public string Token { get; set; } = string.Empty;

    public DateTimeOffset ExpiresAt { get; set; }

    /// <summary>
    /// Hard end of the login session this token belongs to; copied unchanged on every rotation
    /// so a session cannot be extended forever (see <c>AuthSessionPolicy</c>).
    /// </summary>
    public DateTimeOffset SessionExpiresAt { get; set; }

    public bool IsRevoked { get; set; }

    /// <summary>Timestamp when the token was revoked (logout, rotation, or compromise).</summary>
    public DateTimeOffset? RevokedAt { get; set; }

    /// <summary>SHA-256 hash of the token that replaced this one during rotation. Used to detect reuse attacks.</summary>
    public string? ReplacedByToken { get; set; }

    /// <summary>Reason for revocation: 'logout' | 'rotated' | 'compromised'</summary>
    public string? RevokedReason { get; set; }

    /// <summary>IP address of the client that created this token.</summary>
    public string? IpAddress { get; set; }

    /// <summary>User-Agent of the client that created this token.</summary>
    public string? UserAgent { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual User User { get; set; } = null!;
}

