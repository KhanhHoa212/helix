using System.ComponentModel.DataAnnotations;

namespace Helix.Infrastructure.Options;

/// <summary>
/// Strongly-typed settings for Cloudflare R2 (S3-compatible) object storage.
/// Secrets are NEVER stored in appsettings.json — they are injected via
/// backend/.env (local) or environment variables / Key Vault (production).
/// See backend/.env.example for the full list of variables.
/// </summary>
public class R2Options
{
    public const string SectionName = "R2";

    /// <summary>Default max file size (BR-41): 10 MB. Admin-configurable.</summary>
    public const long DefaultMaxFileSizeBytes = 10 * 1024 * 1024;

    /// <summary>Default presigned URL lifetime for private files: 15 minutes.</summary>
    public const int DefaultPresignedUrlExpiryMinutes = 15;

    [Required]
    public string AccessKeyId { get; set; } = string.Empty;

    [Required]
    public string SecretAccessKey { get; set; } = string.Empty;

    [Required]
    public string Endpoint { get; set; } = string.Empty;

    [Required]
    public string BucketName { get; set; } = string.Empty;

    /// <summary>Optional custom-domain base URL. Storage keys are still the source of truth.</summary>
    public string? PublicUrl { get; set; }

    /// <summary>Max upload size in bytes (BR-41). Defaults to 10 MB.</summary>
    [Range(1, 100 * 1024 * 1024)]
    public long MaxFileSizeBytes { get; set; } = DefaultMaxFileSizeBytes;

    /// <summary>Default presigned URL lifetime in minutes. Defaults to 15.</summary>
    [Range(1, 24 * 60)]
    public int PresignedUrlExpiryMinutes { get; set; } = DefaultPresignedUrlExpiryMinutes;
}
