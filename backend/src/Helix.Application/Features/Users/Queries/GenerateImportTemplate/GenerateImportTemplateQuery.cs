using MediatR;

namespace Helix.Application.Features.Users.Queries.GenerateImportTemplate;

/// <summary>
/// Returns the .xlsx template file for bulk student import.
/// No parameters — the template is deterministic.
/// </summary>
public record GenerateImportTemplateQuery : IRequest<GenerateImportTemplateResult>;

public record GenerateImportTemplateResult(byte[] FileBytes, string ContentType, string FileName);
