using FluentValidation;
using Helix.Application.Features.Files;

namespace Helix.Application.Features.Assignments.Commands.AddAssignmentAttachment;

public class AddAssignmentAttachmentCommandValidator : AbstractValidator<AddAssignmentAttachmentCommand>
{
    public AddAssignmentAttachmentCommandValidator()
    {
        RuleFor(command => command.AssignmentId).GreaterThan(0);
        RuleFor(command => command.FileName).NotEmpty().MaximumLength(255)
            .Must(name => FileUploadPolicy.AllowedExtensions.Contains(Path.GetExtension(name)))
            .WithMessage("File type is not allowed.");
        RuleFor(command => command.FileSize).GreaterThan(0).LessThanOrEqualTo(FileUploadPolicy.MaxFileSizeBytes);
        RuleFor(command => command.FileStream).NotNull();
    }
}
