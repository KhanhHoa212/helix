using FluentValidation;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOverview;

public class GetCoordinatorOverviewQueryValidator : AbstractValidator<GetCoordinatorOverviewQuery>
{
    public GetCoordinatorOverviewQueryValidator() => RuleFor(q => q.SetupIssue).IsInEnum();
}
