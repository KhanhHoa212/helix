namespace Helix.Application.Contracts.Services;

// One readable section of the uploaded exercise file, numbered from 1 in reading order.
public sealed record ExerciseExtractionSource(int Page, string Text);

// AlreadyExtracted carries short stems of questions found in earlier batches so a section boundary does not repeat them.
public sealed record ExerciseExtractionRequest(IReadOnlyList<ExerciseExtractionSource> Sources,
    IReadOnlyList<string> AlreadyExtracted, int MaxQuestions);

public sealed record ExtractedExerciseOption(string Id, string Text);

// AnswerSource: "document" when the file states the key, "ai" when the model proposes it, "none" when unknown.
public sealed record ExtractedExerciseQuestion(
    string Kind,
    string Prompt,
    string? Context,
    IReadOnlyList<ExtractedExerciseOption>? Options,
    IReadOnlyList<string>? AcceptedAnswers,
    string? AnswerSource,
    string? AnswerEvidenceQuote,
    string? Explanation,
    int SourcePage);

public sealed record ExerciseExtractionResult(string Model, IReadOnlyList<ExtractedExerciseQuestion> Questions,
    bool Partial, string? ErrorCode = null, int? ExpectedQuestionCount = null);

// Same AI provider as the question catalog import (Ai:Provider), with a prompt for every exercise question type.
public interface IExerciseQuestionExtractor
{
    bool IsConfigured { get; }
    Task<ExerciseExtractionResult> ExtractAsync(ExerciseExtractionRequest request, CancellationToken ct);
}

public record ExtractedExercisePage(int Number, string Text, string Method, IReadOnlyList<string> Warnings, string ImageKey);

// Reads the readable text of an uploaded exercise file. DOCX embedded images are uploaded as extra image pages
// that the mentor can attach to a question; nothing is executed and no OCR is used.
public interface IExerciseSourceReader
{
    Task<IReadOnlyList<ExtractedExercisePage>> ReadAsync(byte[] content, string fileName, CancellationToken ct);
}

// Same private object store, with an import-specific bound; ordinary uploads retain their 10 MiB policy.
public interface IExerciseSourceStorage
{
    Task<string> UploadPdfAsync(Stream stream, CancellationToken cancellationToken);
    Task<string> UploadWordAsync(Stream stream, CancellationToken cancellationToken);
}
