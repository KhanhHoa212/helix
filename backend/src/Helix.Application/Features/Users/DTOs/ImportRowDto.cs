namespace Helix.Application.Features.Users.DTOs;

/// <summary>
/// Single row from a parsed import file, carrying either valid preview data
/// or per-field validation errors.
/// </summary>
public record ImportRowDto(
    int RowNumber,
    string? FullName,
    string? Email,
    string? Phone,
    bool IsValid,
    List<ImportRowErrorDto> Errors,
    // Student import only (null elsewhere): what submitting this row will do with the account.
    // "New" | "Existing" | "AlreadyInClass" | "Inactive". See ImportAccountStatus.
    string? AccountStatus = null);

public static class ImportAccountStatus
{
    /// <summary>No account with this email: a new Pending student account is created.</summary>
    public const string New = "New";
    /// <summary>An existing student account is reused and enrolled after review.</summary>
    public const string Existing = "Existing";
    /// <summary>Already actively enrolled in the target class: the row is skipped.</summary>
    public const string AlreadyInClass = "AlreadyInClass";
    /// <summary>Deactivated account: skipped until an Admin reactivates it.</summary>
    public const string Inactive = "Inactive";
}

public record ImportRowErrorDto(string Field, string Message, string? Code = null, IReadOnlyDictionary<string, object>? Parameters = null);
