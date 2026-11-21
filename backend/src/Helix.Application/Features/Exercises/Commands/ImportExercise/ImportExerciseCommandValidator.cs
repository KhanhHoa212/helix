using FluentValidation;

namespace Helix.Application.Features.Exercises.Commands.ImportExercise;

public class ImportExerciseCommandValidator : AbstractValidator<ImportExerciseCommand>
{
    public ImportExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255).Must(name => Path.GetExtension(name)?.ToLowerInvariant() is ".pdf" or ".docx" or ".doc");
        RuleFor(x => x.FileSize).InclusiveBetween(5, ExerciseRules.MaxSourceBytes);
        RuleFor(x => x.Content).NotNull();
    }
}
