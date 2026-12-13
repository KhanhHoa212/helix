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
    public void Sections_AreReadInParallelParts_AndEveryPartGetsItsKeyLines()
    {
        var text = "MID-TERM TEST\nTime: 60 minutes\n" +
            "PART 1. Grammar\n" + Items("Grammar", 12) + "\n" +
            "PART 2. Vocabulary\n" + Items("Vocabulary", 12) + "\n" +
            "PART 3. Reading\nRead the passage.\n" + Items("Reading", 12) + "\n" +
            "PART 4. Writing\n" + Items("Writing", 12) + "\n" + Key;

        var parts = ExerciseExtractionParts.Split(Request(text));

        Assert.Equal(4, parts.Count);
        Assert.StartsWith("MID-TERM TEST", parts[0].Request.Sources[0].Text);
        Assert.Contains("PART 1. Grammar", parts[0].Request.Sources[0].Text);
        Assert.Contains("PART 4. Writing", parts[3].Request.Sources[0].Text);
        // Every section numbers its items from 1, so every part carries key lines 1 and 2.
        Assert.All(parts, part => Assert.EndsWith(Key, part.Request.Sources[0].Text));
        var bodies = string.Concat(parts.Select(p => p.Body));
        foreach (var tag in new[] { "Grammar", "Vocabulary", "Reading", "Writing" })
            Assert.Equal(12, bodies.Split($"{tag} question number").Length - 1);
    }

    [Fact]
    public void VietnameseHeadings_AreRecognised()
    {
        var text = "Phần I\n" + Items("A", 15) + "\nPhần II\n" + Items("B", 15) + "\nĐáp án\n1. A";
        var parts = ExerciseExtractionParts.Split(Request(text));
        Assert.Equal(2, parts.Count);
        Assert.All(parts, part => Assert.Contains("Đáp án", part.Request.Sources[0].Text));
    }

    // One option per line: "C. third" or "c) third" looks like the Roman numeral C, but it is a question's third answer. Taking it
    // for a section heading cut questions in half between the parts read at the same time.
    [Theory]
    [InlineData("C. ")]
    [InlineData("c) ")]
    public void ThirdAnswerOption_OnItsOwnLine_IsNotASectionHeading(string third)
    {
        var text = "Grammar: Level A1\n2 questions. Focus: articles.\n" + string.Join("\n", Enumerable.Range(1, 16).Select(i =>
            $"Question {i}. Choose the word that completes sentence number {i} of this worksheet.\nA. first\nB. second\n" +
            $"{third}third\nD. fourth\nAnswer: C\nExplanation: The third option fits sentence {i}."));
        Assert.True(text.Length >= ExerciseExtractionParts.MinCharactersToSplit);

        Assert.Single(ExerciseExtractionParts.Split(Request(text)));
    }

    [Fact]
    public void RomanNumeralHeadings_StillSplit_AndNeverInsideAQuestion()
    {
        static string Section(string heading, string tag, int count) => heading + "\n" + string.Join("\n", Enumerable.Range(1, count).Select(i =>
            $"Question {i}. {tag} sentence number {i} needs the right word from the options below.\nA. first\nB. second\n" +
            "C. third\nD. fourth"));
        // Sections of different lengths, so parts balanced by size would end inside a question if "C." counted as a heading.
        var text = Section("I. Grammar", "Grammar", 9) + "\n" + Section("II. Vocabulary", "Vocabulary", 3) + "\n" +
            Section("III. Reading", "Reading", 6) + "\n" + Section("IV. Writing", "Writing", 6);

        var parts = ExerciseExtractionParts.Split(Request(text));

        Assert.Equal(4, parts.Count);
        Assert.Equal(["I. Grammar", "II. Vocabulary", "III. Reading", "IV. Writing"], parts.Select(p => p.Body.Split('\n')[0]));
        Assert.Equal([9, 3, 6, 6], parts.Select(part => part.Body.Split("\nC. third").Length - 1));
    }

    [Fact]
    public void EachPart_GetsOnlyTheKeyLinesForItsOwnItems()
    {
        static string Numbered(int from, int to, string tag) => string.Join("\n", Enumerable.Range(from, to - from + 1)
            .Select(i => $"{i}. {tag} question {i} with enough words to make the section long enough for splitting it."));
        var text = "PART 1\n" + Numbered(1, 15, "Grammar") + "\nPART 2\n" + Numbered(16, 30, "Reading") +
            "\nANSWER KEY\n1. B\n15. C\n16. A, C\n30. F\n29–30. Writing: marked by the teacher.";

        var parts = ExerciseExtractionParts.Split(Request(text));

        Assert.Equal(2, parts.Count);
        var first = parts[0].Request.Sources[0].Text;
        var second = parts[1].Request.Sources[0].Text;
        Assert.Contains("1. B", first);
        Assert.DoesNotContain("16. A, C", first);
        Assert.DoesNotContain("29–30", first);
        Assert.Contains("16. A, C", second);
        Assert.Contains("29–30. Writing", second);
        Assert.DoesNotContain("\n1. B", second);
        Assert.DoesNotContain("ANSWER KEY", parts[0].Body);
    }

    [Theory]
    [InlineData("She usually ___ to school by bus.", true)]
    [InlineData("I (A) have (B) <u>went</u> to Hue (C) three times.", true)]
    [InlineData("Identify the correct answers for item 16.", false)]
    [InlineData("Statement for item 21.", false)]
    public void Guard_KeepsOnlyQuestionsCopiedFromTheirPart(string prompt, bool kept)
    {
        const string body = "1. She usually ___ to school by bus.\n35. I (A) have (B) went to Hue (C) three times (D) so far.";
        var question = new ExtractedExerciseQuestion("SingleChoice", prompt, "", null, null, "ai", null, null, 1);
        Assert.Equal(kept, ExerciseExtractionGuard.ComesFrom(question, body));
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
