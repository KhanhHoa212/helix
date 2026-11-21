using FluentValidation;

namespace Helix.Application.Features.Enrollments.Commands.DropStudent;

public class DropStudentCommandValidator : AbstractValidator<DropStudentCommand>
{
    public const int MaxReasonLength = 500;

    public DropStudentCommandValidator()
    {
        RuleFor(request => request.StudentId).GreaterThan(0);
        RuleFor(request => request.ClassId).GreaterThan(0);
        RuleFor(request => request.Reason)
            .MaximumLength(MaxReasonLength)
            .When(request => request.Reason is not null);
    }
}
