using FluentValidation;

namespace Helix.Application.Features.Grades.Commands.ReturnGrade;

public class ReturnGradeCommandValidator : AbstractValidator<ReturnGradeCommand>
{
    public ReturnGradeCommandValidator()
    {
        RuleFor(command => command.SubmissionId).GreaterThan(0);
        RuleFor(command => command.ExpectedSubmissionUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
