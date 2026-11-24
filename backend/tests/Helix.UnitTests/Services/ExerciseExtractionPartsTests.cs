using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Services;

public sealed class ExerciseExtractionPartsTests
{
    private const string Key = "ANSWER KEY\n1. B\n2. C";

    private static string Items(string tag, int count) =>
        string.Join("\n", Enumerable.Range(1, count).Select(i =>
            $"{i}. {tag} question number {i} with some words to make it long enough. A. one B. two C. three D. four"));

    private static ExerciseExtractionRequest Request(string text) => new([new(1, text)], [], 60);

    [Fact]
    public void ShortBatch_StaysInOnePart() =>
        Assert.Single(ExerciseExtractionParts.Split(Request("PART 1\n1. Short?\nPART 2\n2. Short?")));

    [Fact]
    public void BatchWithoutHeadings_StaysInOnePart() =>
        Assert.Single(ExerciseExtractionParts.Split(Request(Items("Plain", 60))));

    [Fact]
    public void Sections_AreReadInParallelParts_AndEveryPartGetsTheAnswerKey()
    {
        var text = "MID-TERM TEST\nTime: 60 minutes\n" +
            "PART 1. Grammar\n" + Items("Grammar", 12) + "\n" +
            "PART 2. Vocabulary\n" + Items("Vocabulary", 12) + "\n" +
            "PART 3. Reading\nRead the passage.\n" + Items("Reading", 12) + "\n" +
            "PART 4. Writing\n" + Items("Writing", 12) + "\n" + Key;

        var parts = ExerciseExtractionParts.Split(Request(text));

        Assert.Equal(4, parts.Count);
        Assert.StartsWith("MID-TERM TEST", parts[0].Sources[0].Text);
        Assert.Contains("PART 1. Grammar", parts[0].Sources[0].Text);
        Assert.Contains("PART 4. Writing", parts[3].Sources[0].Text);
        Assert.All(parts, part => Assert.EndsWith(Key, part.Sources[0].Text));
        // Nothing is lost or repeated apart from the shared key.
        var bodies = string.Concat(parts.Select(p => p.Sources[0].Text.Replace(Key, "")));
        foreach (var tag in new[] { "Grammar", "Vocabulary", "Reading", "Writing" })
            Assert.Equal(12, bodies.Split($"{tag} question number").Length - 1);
    }

    [Fact]
    public void VietnameseHeadings_AreRecognised()
    {
        var text = "Phần I\n" + Items("A", 15) + "\nPhần II\n" + Items("B", 15) + "\nĐáp án\n1. A";
        var parts = ExerciseExtractionParts.Split(Request(text));
        Assert.Equal(2, parts.Count);
        Assert.All(parts, part => Assert.Contains("Đáp án", part.Sources[0].Text));
    }

    [Fact]
    public void ExtractionModels_StartWithTheFastModel_ThenTheFallbacksInOrder()
    {
        var models = GeminiExerciseQuestionExtractor.Models(new GeminiOptions
        {
            Model = "gemini-2.5-flash",
            ExtractModel = "gemini-3.5-flash-lite",
            FallbackModels = " gemini-3-flash-preview, ,gemini-3.5-flash-lite,gemini-3.1-flash-lite "
        });

        Assert.Equal(["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-flash-lite"], models);
        Assert.Equal(["gemini-2.5-flash"], GeminiExerciseQuestionExtractor.Models(new GeminiOptions { Model = "gemini-2.5-flash" }));
    }
}
