using FluentValidation;

namespace Helix.Application.Features.AiFeedback.Commands.ReEvaluateSubmissionAiFeedback;

public class ReEvaluateSubmissionAiFeedbackCommandValidator : AbstractValidator<ReEvaluateSubmissionAiFeedbackCommand>
{
    public ReEvaluateSubmissionAiFeedbackCommandValidator()
    {
        RuleFor(x => x.SubmissionId).GreaterThan(0);
        RuleFor(x => x.Language)
            .Must(language => language is null || AiFeedbackLanguages.IsSupported(language))
            .WithMessage("Ngôn ngữ phản hồi AI không hợp lệ (chỉ hỗ trợ vi hoặc en).");
    }
}
