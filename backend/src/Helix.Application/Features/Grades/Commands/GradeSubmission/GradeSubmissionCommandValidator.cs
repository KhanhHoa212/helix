using FluentValidation;

namespace Helix.Application.Features.Grades.Commands.GradeSubmission;

public class GradeSubmissionCommandValidator : AbstractValidator<GradeSubmissionCommand>
{
    public GradeSubmissionCommandValidator()
    {
        RuleFor(command => command.SubmissionId).GreaterThan(0);
        RuleFor(command => command.Score).GreaterThanOrEqualTo(0).PrecisionScale(6, 2, false);
        RuleFor(command => command.Feedback).NotEmpty();
        RuleFor(command => command.ChangeReason).MaximumLength(500);
        RuleFor(command => command.ExpectedSubmissionUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
