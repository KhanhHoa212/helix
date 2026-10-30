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
    List<ImportRowErrorDto> Errors);

public record ImportRowErrorDto(string Field, string Message, string? Code = null, IReadOnlyDictionary<string, object>? Parameters = null);
