using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using MediatR;

namespace Helix.Application.Features.StudentImports.Queries.GenerateStudentImportTemplate;

public record GenerateStudentImportTemplateQuery(string? Language = null) : IRequest<GenerateImportTemplateResult>;
