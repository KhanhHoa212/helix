using System.ComponentModel.DataAnnotations;
using FluentValidation;
using Helix.Application.Features.Users;

namespace Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;

public class SubmitImportBatchCommandValidator : AbstractValidator<SubmitImportBatchCommand>
{
    public SubmitImportBatchCommandValidator()
    {
        RuleFor(request => request.ClientRequestId).NotEmpty();
        RuleFor(request => request.FileName).MaximumLength(255);
        RuleFor(request => request.Rows).Cascade(CascadeMode.Stop)
            .NotNull().NotEmpty().Must(rows => rows.Count <= 500)
            .WithMessage("A batch must contain between 1 and 500 student rows.");
        When(request => request.Rows is not null, () =>
        {
            RuleForEach(request => request.Rows).NotNull().SetValidator(new SubmitImportBatchRowValidator());
            RuleFor(request => request.Rows)
                .Must(rows => rows.Where(row => row is not null).Select(row => row.SourceRowNumber).Distinct().Count()
                    == rows.Count(row => row is not null))
                .WithMessage("Source row numbers must be unique.");
            RuleFor(request => request.Rows)
                .Must(rows => rows.Where(row => row is not null).Select(row => row.Email?.Trim().ToLowerInvariant())
                    .Distinct(StringComparer.Ordinal).Count() == rows.Count(row => row is not null))
                .WithMessage("Each student email may appear only once in a batch.");
        });
    }
}

public class SubmitImportBatchRowValidator : AbstractValidator<SubmitImportBatchRow>
{
    public SubmitImportBatchRowValidator()
    {
        RuleFor(row => row.SourceRowNumber).InclusiveBetween(2, 1048576);
        RuleFor(row => row.FullName).NotEmpty().MaximumLength(150);
        RuleFor(row => row.Email).Cascade(CascadeMode.Stop).NotEmpty().MaximumLength(150)
            .Must(email => new EmailAddressAttribute().IsValid(email.Trim())).WithMessage("Invalid email format.");
        RuleFor(row => row.Phone).MaximumLength(20)
            .Must(UserAdminGuards.IsValidPhoneNumber).WithMessage("Invalid phone number format.");
    }
}
