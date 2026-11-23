using FluentValidation;

namespace Helix.Application.Features.Enrollments.Queries.GetTransferTargets;

public class GetTransferTargetsQueryValidator : AbstractValidator<GetTransferTargetsQuery>
{
    public GetTransferTargetsQueryValidator()
    {
        RuleFor(q => q.SourceClassId).GreaterThan(0);
        RuleFor(q => q.StudentId).GreaterThan(0);
        RuleFor(q => q.Search).MaximumLength(200);
        RuleFor(q => q.PageNumber).GreaterThan(0);
        RuleFor(q => q.PageSize).InclusiveBetween(1, 100);
        RuleFor(q => q).Must(q => ((long)q.PageNumber - 1) * q.PageSize <= int.MaxValue)
            .WithMessage("The requested page is outside the supported range.");
    }
}
