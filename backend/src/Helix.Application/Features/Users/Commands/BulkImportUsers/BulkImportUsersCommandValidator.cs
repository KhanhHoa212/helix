using FluentValidation;

namespace Helix.Application.Features.Users.Commands.BulkImportUsers;

public class BulkImportUsersCommandValidator : AbstractValidator<BulkImportUsersCommand>
{
    private const int MaxRows = 500;

    public BulkImportUsersCommandValidator()
    {
        RuleFor(x => x.ClientRequestId)
            .NotEmpty().WithMessage("Client request ID is required.");

        // Students are imported into an existing class; account-only imports are not allowed.
        RuleFor(x => x.ClassId)
            .NotNull().WithMessage("A target class is required for student import.")
            .GreaterThan(0).WithMessage("Class ID must be greater than zero.");

        RuleFor(x => x.Rows)
            .NotNull().WithMessage("Rows list is required.")
            .Must(rows => rows.Count > 0).WithMessage("At least one row is required.")
            .Must(rows => rows.Count <= MaxRows).WithMessage($"Cannot import more than {MaxRows} rows at a time.")
            .Must(HaveDistinctEmails).WithMessage("The import list contains duplicate email addresses within the file.");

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

    /// <summary>
    /// The validate-file step already rejects intra-file duplicates, but confirm
    /// accepts raw JSON rows so direct API calls could bypass it and hit the
    /// uq_users_email constraint. Compare normalized emails for a clean 400.
    /// </summary>
    private static bool HaveDistinctEmails(List<BulkImportUserRow> rows)
    {
        var normalized = rows
            .Where(row => !string.IsNullOrWhiteSpace(row.Email))
            .Select(row => row.Email.Trim().ToLowerInvariant())
            .ToList();
        return normalized.Distinct(StringComparer.Ordinal).Count() == normalized.Count;
    }
}
