using FluentValidation;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Account.Commands.UpdateMyPreferences;

/// <summary>
/// Saves the signed-in user's UI theme and navigation shell layout to their account record so
/// preferences roam seamlessly across browsers and devices. Non-null fields update; null leaves
/// the existing stored value intact.
/// </summary>
public sealed record UpdateMyPreferencesCommand(string? UiTheme, string? NavLayout)
    : IRequest<AccountPreferencesDto>;

public static class AccountPreferenceValues
{
    public static readonly IReadOnlySet<string> AllowedThemes =
        new HashSet<string>(StringComparer.Ordinal) { "light", "paper", "dusk", "lagoon" };

    public static readonly IReadOnlySet<string> AllowedLayouts =
        new HashSet<string>(StringComparer.Ordinal) { "header", "sidebar" };
}

public sealed class UpdateMyPreferencesCommandValidator : AbstractValidator<UpdateMyPreferencesCommand>
{
    public UpdateMyPreferencesCommandValidator()
    {
        When(x => x.UiTheme is not null, () =>
        {
            RuleFor(x => x.UiTheme!)
                .Must(v => AccountPreferenceValues.AllowedThemes.Contains(v.Trim().ToLowerInvariant()))
                .WithMessage("Unsupported UI theme.");
        });

        When(x => x.NavLayout is not null, () =>
        {
            RuleFor(x => x.NavLayout!)
                .Must(v => AccountPreferenceValues.AllowedLayouts.Contains(v.Trim().ToLowerInvariant()))
                .WithMessage("Unsupported navigation layout.");
        });
    }
}

public sealed class UpdateMyPreferencesCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser)
    : IRequestHandler<UpdateMyPreferencesCommand, AccountPreferencesDto>
{
    public async Task<AccountPreferencesDto> Handle(
        UpdateMyPreferencesCommand request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var user = await context.Users
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        var changed = false;
        if (request.UiTheme is not null)
        {
            var normalizedTheme = request.UiTheme.Trim().ToLowerInvariant();
            if (!string.Equals(user.UiTheme, normalizedTheme, StringComparison.Ordinal))
            {
                user.UiTheme = normalizedTheme;
                changed = true;
            }
        }

        if (request.NavLayout is not null)
        {
            var normalizedLayout = request.NavLayout.Trim().ToLowerInvariant();
            if (!string.Equals(user.NavLayout, normalizedLayout, StringComparison.Ordinal))
            {
                user.NavLayout = normalizedLayout;
                changed = true;
            }
        }

        if (changed)
        {
            await context.SaveChangesAsync(cancellationToken);
        }

        return new AccountPreferencesDto(user.UiTheme, user.NavLayout);
    }
}
