using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Queries.GetStats;

public sealed class GetClassAssistantStatsQueryValidator : AbstractValidator<GetClassAssistantStatsQuery>
{
    public GetClassAssistantStatsQueryValidator() => RuleFor(x => x.Days).InclusiveBetween(1, 365);
}
