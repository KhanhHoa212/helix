using MediatR;

namespace Helix.Application.Features.Users.Queries.GenerateImportTemplate;

/// <summary>
/// Returns the .xlsx template file for bulk student import.
/// The optional approval variant changes instructions only; the data contract is identical.
/// </summary>
public record GenerateImportTemplateQuery(bool RequiresApproval = false, string? Language = null) : IRequest<GenerateImportTemplateResult>;

public record GenerateImportTemplateResult(byte[] FileBytes, string ContentType, string FileName);
