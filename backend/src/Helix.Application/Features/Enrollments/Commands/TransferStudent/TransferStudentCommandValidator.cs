using FluentValidation;

namespace Helix.Application.Features.Enrollments.Commands.TransferStudent;

public class TransferStudentCommandValidator : AbstractValidator<TransferStudentCommand>
{
    public TransferStudentCommandValidator()
    {
        RuleFor(request => request.StudentId).GreaterThan(0);
        RuleFor(request => request.SourceClassId).GreaterThan(0);
        RuleFor(request => request.TargetClassId).GreaterThan(0)
            .NotEqual(request => request.SourceClassId);
    }
}
