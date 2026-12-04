using System.Text.Json;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.UnitTests.Features.AiPractice;

namespace Helix.UnitTests.Services;

/// <summary>Fake Gemini replies to the practice generators.</summary>
internal static class PracticeReplies
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>The body Gemini answers with, carrying <paramref name="text"/> as the generated text.</summary>
    public static string Body(string text) =>
        JsonSerializer.Serialize(new { candidates = new[] { new { content = new { parts = new[] { new { text } } } } } });

    public static string Body(IEnumerable<AiWorkoutQuestionDto> questions) => Body(JsonSerializer.Serialize(questions, Json));

    /// <summary>A practice set that passes the shape check: five questions, four different options each, one correct id.</summary>
    public static string Usable => Body(PracticeQuestionValidatorTests.Five());
}
