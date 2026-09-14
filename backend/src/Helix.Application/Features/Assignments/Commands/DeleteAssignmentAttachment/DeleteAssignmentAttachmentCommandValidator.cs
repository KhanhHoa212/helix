using FluentValidation;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignmentAttachment;

public class DeleteAssignmentAttachmentCommandValidator : AbstractValidator<DeleteAssignmentAttachmentCommand>
{
    public DeleteAssignmentAttachmentCommandValidator()
    {
        RuleFor(command => command.AssignmentId).GreaterThan(0);
        RuleFor(command => command.AttachmentId).GreaterThan(0);
    }
}
