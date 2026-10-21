using FluentValidation;

namespace Helix.Application.Features.Files.Commands.UploadFile;

public class UploadFileCommandValidator : AbstractValidator<UploadFileCommand>
{
    public UploadFileCommandValidator()
    {
        RuleFor(x => x.FileStream)
            .NotNull().WithMessage("File is required.");

        RuleFor(x => x.FileName)
            .NotEmpty().WithMessage("File name is required.")
            .Must(HaveAllowedExtension)
            .WithMessage($"File type is not allowed. Allowed types: {string.Join(", ", FileUploadPolicy.AllowedExtensions)}.");

        RuleFor(x => x.ContentType)
            .NotEmpty().WithMessage("Content type is required.");

        RuleFor(x => x.FileSize)
            .GreaterThan(0).WithMessage("File is empty.")
            .LessThanOrEqualTo(FileUploadPolicy.MaxFileSizeBytes)
            .WithMessage($"File size exceeds the maximum allowed size of {FileUploadPolicy.MaxFileSizeBytes / (1024 * 1024)} MB (BR-41).");
    }

    private static bool HaveAllowedExtension(string fileName)
    {
        if (string.IsNullOrWhiteSpace(fileName))
        {
            return false;
        }

        return FileUploadPolicy.AllowedExtensions.Contains(Path.GetExtension(fileName));
    }
}
