using FluentValidation;

namespace Helix.Application.Features.AiFeedback.Commands.RegenerateQuestionFeedback;

public class RegenerateQuestionFeedbackCommandValidator : AbstractValidator<RegenerateQuestionFeedbackCommand>
{
    public RegenerateQuestionFeedbackCommandValidator()
    {
        RuleFor(x => x.AssignmentId)
            .GreaterThan(0)
            .WithMessage("AssignmentId must be greater than 0.");

        RuleFor(x => x.QuestionId)
            .NotEmpty()
            .WithMessage("QuestionId is required.");
    }
}

