using FluentValidation;

namespace Helix.Application.Features.Files.Queries.GetFileAccessUrl;

public class GetFileAccessUrlQueryValidator : AbstractValidator<GetFileAccessUrlQuery>
{
    public GetFileAccessUrlQueryValidator()
    {
        RuleFor(x => x.StorageKey)
            .NotEmpty().WithMessage("Storage key is required.");

        When(x => x.ExpiryMinutes.HasValue, () =>
        {
            RuleFor(x => x.ExpiryMinutes!.Value)
                .InclusiveBetween(1, 24 * 60)
                .WithMessage("Expiry must be between 1 and 1440 minutes.");
        });
    }
}
