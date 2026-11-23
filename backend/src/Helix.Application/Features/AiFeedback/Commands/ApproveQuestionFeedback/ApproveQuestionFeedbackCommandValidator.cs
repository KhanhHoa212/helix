using FluentValidation;

namespace Helix.Application.Features.AiFeedback.Commands.ApproveQuestionFeedback;

public class ApproveQuestionFeedbackCommandValidator : AbstractValidator<ApproveQuestionFeedbackCommand>
{
    public ApproveQuestionFeedbackCommandValidator()
    {
        RuleFor(x => x.AssignmentId)
            .GreaterThan(0)
            .WithMessage("AssignmentId must be greater than 0.");

        RuleFor(x => x.QuestionId)
            .NotEmpty()
            .WithMessage("QuestionId is required.");
    }
}

