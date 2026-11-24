using Helix.Application.Features.ProficiencySummary;

namespace Helix.Application.Contracts.Services;

/// <summary>Asks the configured text AI to write the proficiency summary of an evidence pack. It never reads or writes the database.</summary>
public interface IProficiencySummaryGenerator
{
    Task<ProficiencySummaryGeneration> GenerateAsync(ProficiencyEvidence evidence, string language, CancellationToken cancellationToken);
}

/// <param name="Content">The answer as the model wrote it, parsed; null when the provider failed. The handler checks it with
/// <see cref="ProficiencySummaryPrompt.Accept"/> before anything is stored.</param>
public sealed record ProficiencySummaryGeneration(string Model, ProficiencySummaryContent? Content, string? ErrorCode);
