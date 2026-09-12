using FluentValidation;

namespace Helix.Application.Features.Grades.Queries.GetGradeHistory;

public class GetGradeHistoryQueryValidator : AbstractValidator<GetGradeHistoryQuery>
{
    public GetGradeHistoryQueryValidator()
    {
        RuleFor(query => query.SubmissionId).GreaterThan(0);
    }
}
