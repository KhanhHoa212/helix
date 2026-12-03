using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Queries.GetConversations;

public sealed class GetClassAssistantConversationsQueryValidator : AbstractValidator<GetClassAssistantConversationsQuery>
{
    public GetClassAssistantConversationsQueryValidator()
    {
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
        RuleFor(query => query)
            .Must(query => ((long)query.PageNumber - 1) * query.PageSize <= int.MaxValue)
            .WithMessage("The requested page is outside the supported range.");
    }
}
