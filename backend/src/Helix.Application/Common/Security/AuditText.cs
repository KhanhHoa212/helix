namespace Helix.Application.Common.Security;

/// <summary>Clips audit text to the audit_logs column limits so a long value can never fail a save.</summary>
internal static class AuditText
{
    public static string? Truncate(
        [System.Diagnostics.CodeAnalysis.NotNullIfNotNull(nameof(value))] string? value,
        int maxLength) =>
        value is null || value.Length <= maxLength ? value : value[..maxLength];
}
