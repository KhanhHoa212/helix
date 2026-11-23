using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;

namespace Helix.Application.Features.Academic.Deletion;

/// <summary>The numbers shown in the confirmation dialog before a record is deleted together with its contents.</summary>
public record GetDeletionImpactQuery(AcademicDeletionKind Kind, long Id) : IRequest<AcademicDeletionImpact>;

public class GetDeletionImpactQueryValidator : AbstractValidator<GetDeletionImpactQuery>
{
    public GetDeletionImpactQueryValidator()
    {
        RuleFor(x => x.Kind).IsInEnum();
        RuleFor(x => x.Id).GreaterThan(0);
    }
}

public class GetDeletionImpactQueryHandler(IApplicationDbContext context, IDateTimeService clock)
    : IRequestHandler<GetDeletionImpactQuery, AcademicDeletionImpact>
{
    public async Task<AcademicDeletionImpact> Handle(GetDeletionImpactQuery request, CancellationToken cancellationToken) =>
        await AcademicDeletionScope.ReadAsync(
            context, new AcademicDeletionRoot(request.Kind, request.Id), clock.UtcNow, cancellationToken)
        ?? throw new NotFoundException(AcademicDeletionScope.EntityName(request.Kind), request.Id);
}
