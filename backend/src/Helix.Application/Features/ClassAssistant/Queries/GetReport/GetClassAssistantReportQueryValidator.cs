using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Queries.GetReport;

public sealed class GetClassAssistantReportQueryValidator : AbstractValidator<GetClassAssistantReportQuery>
{
    public GetClassAssistantReportQueryValidator() => RuleFor(x => x.Days).InclusiveBetween(1, 365);
}
