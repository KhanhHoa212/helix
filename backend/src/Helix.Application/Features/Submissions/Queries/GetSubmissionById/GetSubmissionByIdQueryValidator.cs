using FluentValidation;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionById;

public class GetSubmissionByIdQueryValidator : AbstractValidator<GetSubmissionByIdQuery>
{
    public GetSubmissionByIdQueryValidator()
    {
        RuleFor(query => query.SubmissionId).GreaterThan(0);
    }
}
