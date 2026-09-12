using FluentValidation;
using Helix.Application.Features.Files;

namespace Helix.Application.Features.Submissions.Commands.CreateSubmission;

public class CreateSubmissionCommandValidator : AbstractValidator<CreateSubmissionCommand>
{
    public CreateSubmissionCommandValidator()
    {
        RuleFor(command => command.AssignmentId).GreaterThan(0);
        RuleFor(command => command.IdempotencyKey).NotEmpty();
        RuleFor(command => command)
            .Must(command => !string.IsNullOrWhiteSpace(command.TextResponse) || command.Files.Count > 0)
            .WithMessage("A text response or at least one file is required.");
        RuleForEach(command => command.Files).ChildRules(file =>
        {
            file.RuleFor(item => item.FileName).NotEmpty().MaximumLength(255);
            file.RuleFor(item => item.FileSize).GreaterThan(0).LessThanOrEqualTo(FileUploadPolicy.MaxFileSizeBytes);
            file.RuleFor(item => item.FileName)
                .Must(name => FileUploadPolicy.AllowedExtensions.Contains(Path.GetExtension(name)))
                .WithMessage("File type is not allowed.");
        });
    }
}
