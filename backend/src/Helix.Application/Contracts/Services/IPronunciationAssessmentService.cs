using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Contracts.Services;

/// <summary>
/// Client for the self-hosted pronunciation-service (Wav2Vec2 CTC + calibrated GOP).
/// Best-effort: implementations return <c>null</c> when the service is disabled,
/// unreachable or rejects the audio, so a speaking turn never fails because of it.
/// </summary>
public interface IPronunciationAssessmentService
{
    Task<PronunciationAssessmentResult?> AssessAsync(
        byte[] audioBytes,
        string fileName,
        string contentType,
        string targetText,
        CancellationToken cancellationToken = default);
}
