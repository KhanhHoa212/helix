using MediatR;

namespace Helix.Application.Features.Users.Queries.GenerateImportTemplate;

public class GenerateImportTemplateQueryHandler
    : IRequestHandler<GenerateImportTemplateQuery, GenerateImportTemplateResult>
{
    public Task<GenerateImportTemplateResult> Handle(
        GenerateImportTemplateQuery request,
        CancellationToken cancellationToken)
    {
        var bytes = ImportTemplateXlsxBuilder.Build(request.RequiresApproval, request.Language);

        return Task.FromResult(new GenerateImportTemplateResult(
            bytes,
            ImportTemplateXlsxBuilder.ContentType,
            ImportTemplateXlsxBuilder.FileName));
    }
}
