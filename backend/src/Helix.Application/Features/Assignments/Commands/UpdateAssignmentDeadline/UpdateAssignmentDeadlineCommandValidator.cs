using FluentValidation;

namespace Helix.Application.Features.Assignments.Commands.UpdateAssignmentDeadline;

public class UpdateAssignmentDeadlineCommandValidator : AbstractValidator<UpdateAssignmentDeadlineCommand>
{
    public UpdateAssignmentDeadlineCommandValidator()
    {
        RuleFor(command => command.AssignmentId).GreaterThan(0);
        RuleFor(command => command.NewDeadline).NotEqual(default(DateTimeOffset));
        RuleFor(command => command.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
