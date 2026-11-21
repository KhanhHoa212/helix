using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using Helix.Application.Features.Users;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Account.Commands.UpdateMyAccount;

/// <summary>
/// Updates the current user's own contact details. <paramref name="FullName"/> null keeps the
/// current name; students cannot change it (see <see cref="AccountRules.CanEditFullName"/>).
/// Email, role and status are never editable here.
/// </summary>
public sealed record UpdateMyAccountCommand(string? FullName, string? Phone)
    : IRequest<AccountProfileDto>, IAuditableCommand
{
    public string AuditAction => "Account.ProfileUpdated";
    public string? AuditEntityType => "User";
}

public sealed class UpdateMyAccountCommandValidator : AbstractValidator<UpdateMyAccountCommand>
{
    public UpdateMyAccountCommandValidator()
    {
        When(x => x.FullName is not null, () =>
        {
            RuleFor(x => x.FullName!)
                .Must(name => !string.IsNullOrWhiteSpace(name)).WithMessage("Full name is required.")
                .MaximumLength(AccountRules.MaxFullNameLength)
                .WithMessage($"Full name must not exceed {AccountRules.MaxFullNameLength} characters.");
        });

        When(x => !string.IsNullOrWhiteSpace(x.Phone), () =>
        {
            RuleFor(x => x.Phone!)
                .MaximumLength(AccountRules.MaxPhoneLength)
                .WithMessage($"Phone must not exceed {AccountRules.MaxPhoneLength} characters.")
                .Must(UserAdminGuards.IsValidPhoneNumber)
                .WithMessage("Phone number is invalid.");
        });
    }
}

public sealed class UpdateMyAccountCommandHandler : IRequestHandler<UpdateMyAccountCommand, AccountProfileDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public UpdateMyAccountCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AccountProfileDto> Handle(UpdateMyAccountCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var user = await _context.Users
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        if (request.FullName is not null)
        {
            var fullName = request.FullName.Trim();
            if (!string.Equals(fullName, user.FullName, StringComparison.Ordinal))
            {
                if (!AccountRules.CanEditFullName(user.Role))
                {
                    throw new ForbiddenAccessException(
                        "Students cannot change their name. Please contact Hope School or an administrator.",
                        AccountConflictCodes.NameManagedBySchool);
                }

                user.FullName = fullName;
            }
        }

        user.Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();

        await _context.SaveChangesAsync(cancellationToken);
        return AccountProfileDto.From(user);
    }
}
