using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Assessments.Commands.CreateBank;

public class CreateBankCommandValidator : AbstractValidator<CreateBankCommand>
{
    public CreateBankCommandValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(255);
        RuleFor(x => x.ClassId).GreaterThan(0).When(x => x.Type == BankType.Class);
    }
}
