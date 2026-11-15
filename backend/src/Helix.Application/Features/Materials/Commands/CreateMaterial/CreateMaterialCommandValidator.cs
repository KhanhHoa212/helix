using FluentValidation;
using Helix.Application.Features.Files;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Materials.Commands.CreateMaterial;

public class CreateMaterialCommandValidator : AbstractValidator<CreateMaterialCommand>
{
    public CreateMaterialCommandValidator()
    {
        RuleFor(command => command.ClassId).GreaterThan(0).When(command => command.ClassId.HasValue);
        RuleFor(command => command.FolderId).GreaterThan(0).When(command => command.FolderId.HasValue);
        RuleFor(command => command.Shared).Equal(false).When(command => command.ClassId.HasValue);
        RuleFor(command => command.FolderId).Null().When(command => command.ClassId.HasValue);
        RuleFor(command => command.Title).NotEmpty().MaximumLength(255);
        RuleFor(command => command.Title)
            .Must(title => title is not null && MaterialLibraryAccess.NormalizeName(title).Length <= 255)
            .WithMessage("The normalized material name must not exceed 255 characters.");
        RuleFor(command => command.FileType).IsInEnum();
        RuleFor(command => command.SkillAreaId).GreaterThan(0);
        RuleFor(command => command.Level).IsInEnum();

        When(command => command.FileType == FileType.Link, () =>
        {
            RuleFor(command => command.ExternalUrl)
                .NotEmpty()
                .MaximumLength(500)
                .Must(url => Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps)
                .WithMessage("External URL must be a valid HTTPS URL.");
            RuleFor(command => command.FileStream).Null();
        });

        When(command => command.FileType != FileType.Link, () =>
        {
            RuleFor(command => command.FileStream).NotNull();
            RuleFor(command => command.FileName).NotEmpty().MaximumLength(255)
                .Must(name => name is not null && FileUploadPolicy.AllowedExtensions.Contains(Path.GetExtension(name)))
                .WithMessage("File type is not allowed.");
            RuleFor(command => command)
                .Must(HaveMatchingFileType)
                .WithMessage("The declared file type does not match the file extension.");
            RuleFor(command => command.FileSize)
                .NotNull().GreaterThan(0).LessThanOrEqualTo(FileUploadPolicy.MaxFileSizeBytes);
        });
    }

    private static bool HaveMatchingFileType(CreateMaterialCommand command)
    {
        var extension = Path.GetExtension(command.FileName ?? string.Empty);
        return command.FileType switch
        {
            FileType.Pdf => extension.Equals(".pdf", StringComparison.OrdinalIgnoreCase),
            FileType.Docx => extension.Equals(".docx", StringComparison.OrdinalIgnoreCase),
            FileType.Video => extension.Equals(".mp4", StringComparison.OrdinalIgnoreCase),
            FileType.Audio => Helix.Application.Features.Exercises.ExerciseAudio.ContentType(command.FileName) is not null,
            _ => false
        };
    }
}
