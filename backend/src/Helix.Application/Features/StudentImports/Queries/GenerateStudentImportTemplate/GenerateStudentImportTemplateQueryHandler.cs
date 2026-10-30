using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using MediatR;

namespace Helix.Application.Features.StudentImports.Queries.GenerateStudentImportTemplate;

public class GenerateStudentImportTemplateQueryHandler : IRequestHandler<GenerateStudentImportTemplateQuery, GenerateImportTemplateResult>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly ISender _sender;

    public GenerateStudentImportTemplateQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, ISender sender)
    {
        _context = context;
        _currentUser = currentUser;
        _sender = sender;
    }

    public async Task<GenerateImportTemplateResult> Handle(GenerateStudentImportTemplateQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireRepresentative(actor);
        return await _sender.Send(new GenerateImportTemplateQuery(RequiresApproval: true, Language: request.Language), cancellationToken);
    }
}
