using FluentValidation;

namespace Helix.Application.Features.Assignments.Commands.ReopenAssignment;

public class ReopenAssignmentCommandValidator : AbstractValidator<ReopenAssignmentCommand>
{
    public ReopenAssignmentCommandValidator()
    {
        RuleFor(command => command.AssignmentId).GreaterThan(0);
        RuleFor(command => command.NewDeadline).NotEqual(default(DateTimeOffset));
        RuleFor(command => command.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
