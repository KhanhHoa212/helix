using System.Text.Json.Serialization;

namespace Helix.Application.Features.Exercises.DTOs;

// Import/review contracts are PRIVATE to the assigned Mentor. Never return these to students.
public record SourcePageDto(int Number, string Text, string Method, IReadOnlyList<string> Warnings);
public record SourceRegionDto(int Page, decimal X, decimal Y, decimal Width, decimal Height);
public record ExerciseOptionDto(string Id, string Text);
public record ExerciseAudioDto(string StorageKey, string FileName);
public record ExerciseQuestionDto(
    string Id, string Kind, string Prompt, string Context,
    IReadOnlyList<ExerciseOptionDto> Options, IReadOnlyList<string> AcceptedAnswers,
    decimal Points, int SourcePage, bool Reviewed = false,
    SourceRegionDto? Image = null, string? Explanation = null, string? SourceAnswerEvidence = null,
    ExerciseAudioDto? Audio = null, string? AnswerOrigin = null);
// Retained for existing saved JSON compatibility; these review fields no longer gate publication.
public record ExerciseDraftDto(
    IReadOnlyList<ExerciseQuestionDto> Questions,
    IReadOnlyList<int>? ReviewedPages = null,
    string? CoverageNotes = null,
    int? ExtractedBatches = null,
    // Language ("vi" or "en") of AI feedback for this assignment; null means the default (vi).
    string? AiFeedbackLanguage = null);

// Deliberately separate public contract: no answer keys, explanations or raw OCR/source URLs during active test.
public record StudentExerciseQuestionDto(
    string Id, string Kind, string Prompt, string Context,
    IReadOnlyList<ExerciseOptionDto> Options, decimal Points, bool HasImage,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? AcceptedAnswers = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Explanation = null,
    bool HasAudio = false);
public record ExerciseAnswerDto(string QuestionId, string Value);
public record ExerciseEvaluationDto(decimal EarnedPoints, decimal PossiblePoints, bool RequiresManualGrading);
public record ExerciseQuestionEvaluationDto(
    string QuestionId,
    bool? IsCorrect,
    decimal EarnedPoints,
    IReadOnlyList<string>? SelectedWrongOptionIds = null,
    IReadOnlyList<string>? MissingCorrectOptionIds = null);
public record ExerciseDetailedEvaluationDto(
    decimal EarnedPoints,
    decimal PossiblePoints,
    bool RequiresManualGrading,
    IReadOnlyList<ExerciseQuestionEvaluationDto> QuestionEvaluations);
