using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;

public class ChangeAssignmentStatusCommandValidator : AbstractValidator<ChangeAssignmentStatusCommand>
{
    public ChangeAssignmentStatusCommandValidator()
    {
        RuleFor(command => command.AssignmentId).GreaterThan(0);
        RuleFor(command => command.Status)
            .Must(status => status is AssignmentStatus.Published or AssignmentStatus.Closed)
            .WithMessage("Only publish and close actions are supported.");
        RuleFor(command => command.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
