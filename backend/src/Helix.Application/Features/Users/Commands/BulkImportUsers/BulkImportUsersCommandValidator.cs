using FluentValidation;

namespace Helix.Application.Features.Users.Commands.BulkImportUsers;

public class BulkImportUsersCommandValidator : AbstractValidator<BulkImportUsersCommand>
{
    private const int MaxRows = 500;

    public BulkImportUsersCommandValidator()
    {
        RuleFor(x => x.Rows)
            .NotNull().WithMessage("Rows list is required.")
            .Must(rows => rows.Count > 0).WithMessage("At least one row is required.")
            .Must(rows => rows.Count <= MaxRows).WithMessage($"Cannot import more than {MaxRows} rows at a time.");

        RuleForEach(x => x.Rows).ChildRules(row =>
        {
            row.RuleFor(r => r.FullName)
                .NotEmpty().WithMessage("Full name is required.")
                .MaximumLength(150).WithMessage("Full name must not exceed 150 characters.");

            row.RuleFor(r => r.Email)
                .NotEmpty().WithMessage("Email is required.")
                .EmailAddress().WithMessage("Invalid email format.")
                .MaximumLength(150).WithMessage("Email must not exceed 150 characters.");

            row.When(r => !string.IsNullOrWhiteSpace(r.Phone), () =>
            {
                row.RuleFor(r => r.Phone!)
                    .MaximumLength(20).WithMessage("Phone must not exceed 20 characters.")
                    .Must(UserAdminGuards.IsValidPhoneNumber)
                    .WithMessage("Invalid phone number format.");
            });
        });
    }
}
