using FluentValidation;

namespace Helix.Application.Features.Notifications.Queries.GetNotifications;

public class GetNotificationsQueryValidator : AbstractValidator<GetNotificationsQuery>
{
    public GetNotificationsQueryValidator()
    {
        RuleFor(x => x.PageNumber)
            .GreaterThan(0).WithMessage("Page number must be greater than 0.");

        RuleFor(x => x.PageSize)
            .InclusiveBetween(1, 100).WithMessage("Page size must be between 1 and 100.");

        // An unknown category used to fall back to the full list silently.
        RuleFor(x => x.Category)
            .Must(category => string.IsNullOrWhiteSpace(category) || NotificationCategories.Known.Contains(category.Trim()))
            .WithMessage("Category must be one of: all, classes, assignments, system.");
    }
}
