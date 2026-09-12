using FluentValidation;

namespace Helix.Application.Features.Submissions.Commands.WithdrawSubmission;

public class WithdrawSubmissionCommandValidator : AbstractValidator<WithdrawSubmissionCommand>
{
    public WithdrawSubmissionCommandValidator()
    {
        RuleFor(command => command.SubmissionId).GreaterThan(0);
        RuleFor(command => command.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
