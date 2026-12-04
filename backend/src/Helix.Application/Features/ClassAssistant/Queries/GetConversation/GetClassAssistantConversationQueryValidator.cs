using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Queries.GetConversation;

public sealed class GetClassAssistantConversationQueryValidator : AbstractValidator<GetClassAssistantConversationQuery>
{
    public GetClassAssistantConversationQueryValidator()
    {
        RuleFor(x => x.Id).GreaterThan(0);
        RuleFor(x => x.Language).Must(value => value is null or "vi" or "en");
    }
}
