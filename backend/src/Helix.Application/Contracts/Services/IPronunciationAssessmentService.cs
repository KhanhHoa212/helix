using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Contracts.Services;

/// <summary>
/// Client for the self-hosted pronunciation-service (Wav2Vec2 CTC + calibrated GOP).
/// Best-effort: implementations return <c>null</c> when the service is disabled,
/// unreachable or rejects the audio, so a speaking turn never fails because of it.
/// <c>referenceIsTranscript</c>: the target text is a transcript of what the learner said (not a sentence they were asked to read),
/// so the service may judge whether the recording really fits it. Leave it false for read-aloud drills such as Fix it.
/// </summary>
public interface IPronunciationAssessmentService
{
    Task<PronunciationAssessmentResult?> AssessAsync(
        byte[] audioBytes,
        string fileName,
        string contentType,
        string targetText,
        CancellationToken cancellationToken = default,
        bool referenceIsTranscript = false);
}
