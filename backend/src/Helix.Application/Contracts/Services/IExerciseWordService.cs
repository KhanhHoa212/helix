namespace Helix.Application.Contracts.Services;

// DOCX is read locally without OCR, Office automation, or remote document services.
public interface IExerciseWordService
{
    void Validate(Stream source);
    Task<IReadOnlyList<ExtractedExercisePage>> ExtractAsync(string sourceKey, CancellationToken cancellationToken);
}
