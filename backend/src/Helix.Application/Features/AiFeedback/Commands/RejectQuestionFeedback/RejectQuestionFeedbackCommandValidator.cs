using FluentValidation;

namespace Helix.Application.Features.AiFeedback.Commands.RejectQuestionFeedback;

public class RejectQuestionFeedbackCommandValidator : AbstractValidator<RejectQuestionFeedbackCommand>
{
    public RejectQuestionFeedbackCommandValidator()
    {
        RuleFor(x => x.AssignmentId)
            .GreaterThan(0)
            .WithMessage("AssignmentId must be greater than 0.");

        RuleFor(x => x.QuestionId)
            .NotEmpty()
            .WithMessage("QuestionId is required.");

        RuleFor(x => x.Reason)
            .NotEmpty()
            .WithMessage("Rejection reason is required.")
            .MaximumLength(500)
            .WithMessage("Rejection reason must not exceed 500 characters.");
    }
}

