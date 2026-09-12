using FluentValidation;
using Helix.Application.Features.Files;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Materials.Commands.CreateMaterial;

public class CreateMaterialCommandValidator : AbstractValidator<CreateMaterialCommand>
{
    public CreateMaterialCommandValidator()
    {
        RuleFor(command => command.ClassId).GreaterThan(0);
        RuleFor(command => command.Title).NotEmpty().MaximumLength(255);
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
            RuleFor(command => command.FileSize)
                .NotNull().GreaterThan(0).LessThanOrEqualTo(FileUploadPolicy.MaxFileSizeBytes);
        });
    }
}
