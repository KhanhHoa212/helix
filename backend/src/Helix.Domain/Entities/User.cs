using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Unified user table — role-based (admin, coordinator, mentor, student, hope_school_representative).
/// Maps to DB table: users
/// </summary>
public class User : BaseEntity
{
    public string FullName { get; set; } = string.Empty;

    public string Email { get; set; } = string.Empty;

    public string? PasswordHash { get; set; }

    public string? GoogleId { get; set; }

    public string? Phone { get; set; }

    public UserRole Role { get; set; }

    public UserStatus Status { get; set; } = UserStatus.Active;

    public string? AvatarUrl { get; set; }

    /// <summary>
    /// Persisted UI color theme preference ("light", "paper", "dusk", "lagoon"). Null uses default light.
    /// </summary>
    public string? UiTheme { get; set; }

    /// <summary>
    /// Persisted UI navigation shell preference ("header", "sidebar"). Null uses the role default.
    /// </summary>
    public string? NavLayout { get; set; }

    /// <summary>
    /// SHA-256 hash (lowercase hex) of the single-use activation token sent via email
    /// (set-password flow); the raw token only exists in the link. Null after activation is
    /// complete or if the account was created with a password.
    /// BR-03: activation links are single-use; expires after <see cref="ActivationTokenExpiresAt"/>.
    /// </summary>
    public string? ActivationToken { get; set; }

    /// <summary>
    /// UTC expiry for the activation token. BR-03: default 72 hours from creation.
    /// </summary>
    public DateTimeOffset? ActivationTokenExpiresAt { get; set; }

    /// <summary>
    /// Consecutive failed login attempts. BR-01: 5 failed attempts lock the account.
    /// Reset to 0 on successful login or administrative unlock.
    /// </summary>
    public int FailedLoginAttempts { get; set; } = 0;

    /// <summary>
    /// UTC timestamp until which the account is locked out from logging in.
    /// BR-01: Locked for 30 minutes after 5 consecutive failed attempts.
    /// Null if the account is not currently locked.
    /// </summary>
    public DateTimeOffset? LockoutEnd { get; set; }

    /// <summary>
    /// SHA-256 hash (lowercase hex) of the single-use password reset token sent via email
    /// (BR-02); the raw token only exists in the link. Null when no reset is pending.
    /// </summary>
    public string? PasswordResetToken { get; set; }

    /// <summary>
    /// UTC expiry for the password reset token. BR-02: 15 minutes from creation.
    /// </summary>
    public DateTimeOffset? PasswordResetTokenExpiresAt { get; set; }

    /// <summary>
    /// Carried in every access token as the <c>sv</c> claim. Incremented when the user's
    /// sessions are ended (password reset, logout, deactivation), which makes every
    /// access token issued before that moment fail validation instead of living until expiry.
    /// </summary>
    public int SecurityVersion { get; set; }

    // Navigation properties
    public virtual ICollection<RefreshToken> RefreshTokens { get; set; } = new List<RefreshToken>();

    public virtual ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();

    public virtual ICollection<AttendanceRecord> AttendanceRecords { get; set; } = new List<AttendanceRecord>();

    public virtual ICollection<Submission> Submissions { get; set; } = new List<Submission>();

    public virtual ICollection<Notification> Notifications { get; set; } = new List<Notification>();

    public virtual LearningProfile? LearningProfile { get; set; }
}
