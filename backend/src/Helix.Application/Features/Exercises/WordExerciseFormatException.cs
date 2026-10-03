namespace Helix.Application.Features.Exercises;

// Only controlled parser diagnostics (no raw XML, file paths or private explanation text).
public sealed class WordExerciseFormatException(string message) : Exception(message);
