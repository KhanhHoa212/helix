namespace Helix.Application.Features.Users.DTOs;

/// <summary>
/// Returned from the validate-import endpoint so the UI can show a preview
/// before the admin commits the import.
/// </summary>
public record BulkImportValidationResultDto(
    int TotalRows,
    int ValidCount,
    int ErrorCount,
    List<ImportRowDto> Rows)
{
    public int ValidRowsCount => ValidCount;
    public int ErrorRowsCount => ErrorCount;
}
