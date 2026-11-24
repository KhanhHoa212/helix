using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseExtractionTests
{
    private static readonly ExtractedExercisePage Page = new(1,
        "Question 1. She ___ to school. A. go B. goes C. going\nAnswer: B\nQuestion 2. Tom is a doctor. True or False?", "text", [], "");

    private static IReadOnlyList<ExerciseQuestionDto> Map(params ExtractedExerciseQuestion[] questions) =>
        ExerciseExtraction.Map(questions, [], [Page], 1);

    [Fact]
    public void DocumentKey_WithQuotationInSource_IsLabelledSource()
    {
        var q = Assert.Single(Map(new ExtractedExerciseQuestion("SingleChoice", "She ___ to school.", "", [new("A", "go"), new("B", "goes")], ["B"], "document", "Answer: B", null, 1)));
        Assert.Equal(["B"], q.AcceptedAnswers);
        Assert.Equal(ExerciseExtraction.OriginSource, q.AnswerOrigin);
        Assert.Equal("Answer: B", q.SourceAnswerEvidence);
    }

    [Fact]
    public void DocumentKey_WithInventedQuotation_IsDowngradedToAi()
    {
        var q = Assert.Single(Map(new ExtractedExerciseQuestion("SingleChoice", "She ___ to school.", "", [new("A", "go"), new("B", "goes")], ["A"], "document", "Answer: A", null, 1)));
        Assert.Equal(ExerciseExtraction.OriginAi, q.AnswerOrigin);
        Assert.Null(q.SourceAnswerEvidence);
    }

    [Fact]
    public void ChoiceKey_GivenAsOptionText_ResolvesToOptionId()
    {
        var q = Assert.Single(Map(new ExtractedExerciseQuestion("SingleChoice", "She ___ to school.", "", [new("A", "go"), new("B", "goes")], ["goes"], "ai", null, null, 1)));
        Assert.Equal(["B"], q.AcceptedAnswers);
    }

    [Fact]
    public void SingleChoice_WithTwoKeys_BecomesMultipleChoice()
    {
        var q = Assert.Single(Map(new ExtractedExerciseQuestion("SingleChoice", "Pick two.", "", [new("A", "a"), new("B", "b"), new("C", "c")], ["A", "C"], "ai", null, null, 1)));
        Assert.Equal("MultipleChoice", q.Kind);
        Assert.Equal(["A", "C"], q.AcceptedAnswers);
    }

    [Fact]
    public void TrueFalse_WithoutOptions_GetsTrueFalseOptions()
    {
        var q = Assert.Single(Map(new ExtractedExerciseQuestion("TrueFalse", "Tom is a doctor.", "", null, ["False"], "ai", null, null, 1)));
        Assert.Equal(["true", "false"], q.Options.Select(o => o.Id));
        Assert.Equal(["false"], q.AcceptedAnswers);
    }

    [Fact]
    public void FillBlank_KeepsExpectedAnswerForMentorButNoAutomaticKey()
    {
        var q = Assert.Single(Map(new ExtractedExerciseQuestion("FillBlank", "She _____ to school.", "", null, ["goes"], "ai", null, null, 1)));
        Assert.Empty(q.AcceptedAnswers);
        Assert.StartsWith(ExerciseExtraction.ExpectedAnswerPrefix + "goes", q.Explanation);
        Assert.Equal(ExerciseExtraction.OriginAi, q.AnswerOrigin);
    }

    [Fact]
    public void ChoiceWithoutOptions_IsKeptAsWrittenAnswer()
    {
        var q = Assert.Single(Map(new ExtractedExerciseQuestion("SingleChoice", "Spell the word.", "", [], ["school"], "ai", null, null, 1)));
        Assert.Equal("ShortAnswer", q.Kind);
        Assert.Empty(q.Options);
    }

    [Fact]
    public void UnknownKind_AndDuplicates_AreDropped_AndIdsContinue()
    {
        var existing = new ExerciseQuestionDto("q1", "Essay", "Write.", "", [], [], 1, 1);
        var mapped = ExerciseExtraction.Map([
            new("Drawing", "Draw a cat.", "", null, null, "none", null, null, 1),
            new("Essay", "Write.", "", null, null, "none", null, null, 1),
            new("ShortAnswer", "Capital of France?", "", null, ["Paris"], "ai", null, null, 9)
        ], [existing], [Page], 1);
        var q = Assert.Single(mapped);
        Assert.Equal("q2", q.Id);
        Assert.Equal(1, q.SourcePage);
        Assert.Empty(ExerciseRules.PublicationErrors(new ExerciseDraftDto([existing, q]), 1, 10)
            .Where(e => !e.Contains("points", StringComparison.OrdinalIgnoreCase) && !e.Contains("score", StringComparison.OrdinalIgnoreCase)));
    }

    [Fact]
    public void Batches_GroupTextSectionsAndSkipImages()
    {
        var pages = new[]
        {
            new ExtractedExercisePage(1, new string('a', 20000), "text", [], ""),
            new ExtractedExercisePage(2, new string('b', 6000), "text", [], ""),
            new ExtractedExercisePage(3, "", "docx-image", [], "private/img.png"),
            new ExtractedExercisePage(4, "short", "text", [], "")
        };
        var batches = ExerciseExtraction.Batches(pages);
        Assert.Equal(2, batches.Count);
        Assert.Equal([1], batches[0]);
        Assert.Equal([2, 4], batches[1]);
    }
}
