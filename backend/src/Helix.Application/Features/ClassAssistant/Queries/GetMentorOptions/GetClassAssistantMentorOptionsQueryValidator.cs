using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Queries.GetMentorOptions;

public sealed class GetClassAssistantMentorOptionsQueryValidator : AbstractValidator<GetClassAssistantMentorOptionsQuery>
{
    public const int MaxSearchLength = 100;

    public GetClassAssistantMentorOptionsQueryValidator()
    {
        RuleFor(x => x.Id).GreaterThan(0);
        RuleFor(x => x.Search).MaximumLength(MaxSearchLength);
        RuleFor(x => x.Language).Must(value => value is "vi" or "en").WithMessage("Language must be 'vi' or 'en'.");
    }
}
