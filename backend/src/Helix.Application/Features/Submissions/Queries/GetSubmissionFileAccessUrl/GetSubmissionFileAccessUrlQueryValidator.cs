using FluentValidation;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionFileAccessUrl;

public class GetSubmissionFileAccessUrlQueryValidator : AbstractValidator<GetSubmissionFileAccessUrlQuery>
{
    public GetSubmissionFileAccessUrlQueryValidator()
    {
        RuleFor(query => query.SubmissionId).GreaterThan(0);
        RuleFor(query => query.FileId).GreaterThan(0);
    }
}
