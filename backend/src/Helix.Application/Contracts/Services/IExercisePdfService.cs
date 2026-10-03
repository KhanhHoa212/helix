using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Contracts.Services;

public record OcrTextBlock(string Text, double Confidence, IReadOnlyList<IReadOnlyList<double>> Box);
public record ExtractedExercisePage(int Number, string Text, string Method, IReadOnlyList<string> Warnings, string ImageKey,
    IReadOnlyList<OcrTextBlock>? Blocks = null);
public interface IExercisePdfService
{
    bool IsConfigured { get; }
    Task<IReadOnlyList<ExtractedExercisePage>> ExtractAsync(string sourceKey, CancellationToken cancellationToken);
    Task<IReadOnlyList<ExtractedExercisePage>> ExtractAsync(
        string sourceKey,
        Func<CancellationToken, Task>? onHeartbeat,
        Func<CancellationToken, Task>? onGateAcquired,
        CancellationToken cancellationToken);
    Task<string> CropAsync(string pageImageKey, SourceRegionDto region, CancellationToken cancellationToken);
}

// Same private object store, with an import-specific bound; ordinary uploads retain their 10 MiB policy.
public interface IExerciseSourceStorage
{
    Task<string> UploadPdfAsync(Stream stream, CancellationToken cancellationToken);
    Task<string> UploadWordAsync(Stream stream, CancellationToken cancellationToken);
    Task<string> UploadLegacyWordAsync(Stream stream, CancellationToken cancellationToken);
}
