using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Services;

// Document extraction for the question catalog: read in parts at once, each part keeping its segment ids, and the
// same source question returned twice kept once.
public sealed class CatalogExtractionPartsTests
{
    private static string Items(string tag, int count) =>
        string.Join("\n", Enumerable.Range(1, count).Select(i =>
            $"{i}. {tag} question number {i} with enough words to make the section long. A. one B. two C. three D. four"));

    private static CatalogGenerationRequest Request(params CatalogGenerationSource[] sources) =>
        new("ExtractQuestions", ["Grammar"], ["A2"], 40, "", new CatalogLookupDto([new(6, "Grammar", "Grammar", "SingleQuestion")]), sources, true);

    private static CatalogGeneratedProposal Question(string id, string prompt, params string[] options) =>
        new(id, "question", new CatalogQuestionInput
        {
            SkillCode = "Grammar", SkillAreaId = 6, Prompt = prompt,
            Options = options.Select((content, index) => new CatalogOptionInput(((char)('A' + index)).ToString(), content, index, index == 1)).ToArray()
        }, null, [], []);

    [Fact]
    public void LongTest_IsReadInParts_ThatKeepTheirSegmentAndTheirKeyLines()
    {
        var text = "PART 1. Grammar\n" + Items("Grammar", 12) + "\nPART 2. Vocabulary\n" + Items("Vocabulary", 12) +
            "\nPART 3. Reading\n" + Items("Reading", 12) + "\nANSWER KEY\n1. B\n2. C";
        var parts = GeminiCatalogQuestionGenerator.Split(Request(new CatalogGenerationSource(41, 7, "page 1", text)));

        Assert.Equal(3, parts.Count);
        Assert.All(parts, part =>
        {
            var source = Assert.Single(part.Sources);
            Assert.Equal(41, source.SegmentId);          // quotes are still checked against the original segment
            Assert.Contains("ANSWER KEY", source.Text);  // every part can still quote its answers
            Assert.Contains(source.Text.Split('\n')[0], text);
        });
        Assert.Contains("PART 3. Reading", parts[2].Sources[0].Text);
    }

    // A placement or self-study test written one option per line: "C. third" is an answer, not a section heading, so the
    // document is not cut in the middle of a question.
    [Fact]
    public void OptionsOnTheirOwnLines_AreNeverCutBetweenParts()
    {
        var text = "Grammar: Level A1\n" + string.Join("\n", Enumerable.Range(1, 24).Select(i =>
            $"Question {i}. Choose the word that completes sentence number {i} of this placement test.\nA. first\nB. second\n" +
            "C. third\nD. fourth\nAnswer: C"));
        var request = Request(new CatalogGenerationSource(9, 3, "page 1", text));
        Assert.True(text.Length >= ExerciseExtractionParts.MinCharactersToSplit);

        Assert.Same(request, Assert.Single(GeminiCatalogQuestionGenerator.Split(request)));
    }

    [Fact]
    public void ShortTest_StaysInOneRequest()
    {
        var request = Request(new CatalogGenerationSource(1, 1, "page 1", "1. Short?\nA. a B. b"));
        Assert.Same(request, Assert.Single(GeminiCatalogQuestionGenerator.Split(request)));
    }

    [Fact]
    public void SameQuestionTwice_IsKeptOnce_AsTheCopyWithItsOptionWords()
    {
        var kept = GeminiCatalogQuestionGenerator.WithoutRepeats([
            Question("p1", "She (A) is (B) more taller (C) than her (D) sister.", "A", "B", "C", "D"),
            Question("p2", "1. She usually ___ to school by bus.", "go", "goes", "going", "gone"),
            Question("p3", "She usually ___ to school by bus.", "go", "goes", "going", "gone"),
            Question("p4", "She (A) is (B) more taller (C) than her (D) sister.", "is", "more taller", "than", "sister"),
        ]);

        Assert.Equal(["p4", "p2"], kept.Select(p => p.Id));
    }

    [Fact]
    public void QuestionsAlreadyKeptInASet_AreNotAddedAgainOneByOne()
    {
        var set = new CatalogGeneratedProposal("s1", "questionSet", null, new CatalogSetInput
        {
            Title = "Linh", SkillCode = "Reading", SkillAreaId = 3,
            Stimulus = new("Reading", "Linh", "Linh lives in Hue.", null, null, null, 0),
            Questions = [Question("x", "Linh lives with her grandparents.", "True", "False").Question!,
                Question("y", "Linh takes the bus to school.", "True", "False").Question!]
        }, [], []);
        var kept = GeminiCatalogQuestionGenerator.WithoutRepeats([set, Question("p9", "21. Linh lives with her grandparents.", "True", "False")]);
        Assert.Equal(["s1"], kept.Select(p => p.Id));
    }

    [Fact]
    public void Extraction_UsesTheFastModelFirst_GenerationTheMainModel()
    {
        var config = new GeminiOptions { Model = "main", ExtractModel = "fast", FallbackModels = "spare" };
        Assert.Equal(["fast", "spare"], GeminiExerciseQuestionExtractor.Models(config));
        Assert.Equal(["main", "spare"], GeminiCatalogQuestionGenerator.GenerationModels(config));
    }

    [Fact]
    public void QuestionLeftOutByTheModel_IsAskedForAgain_WithItsKeyLine()
    {
        var text = string.Join("\n",
            "Question 10. He asked me where I ___.", "A. live", "B. lived", "C. living", "D. lives",
            "Question 11. The window ___ by the children yesterday.", "A. broke", "B. was broken", "C. is broken", "D. has broke",
            "filler", "filler", "ANSWER KEY", "10. B", "11. B");
        var request = Request(new CatalogGenerationSource(5, 2, "page 1", text));
        var missing = GeminiCatalogQuestionGenerator.MissingBlocks(request, [Question("p1", "He asked me where I ___.", "live", "lived", "living", "lives")]);
        Assert.NotNull(missing);
        Assert.Equal(1, missing.Value.Count);
        var source = Assert.Single(missing.Value.Request.Sources);
        Assert.Equal(5, source.SegmentId);
        Assert.Contains("The window ___ by the children", source.Text);
        Assert.EndsWith("11. B", source.Text);
        Assert.DoesNotContain("He asked me", source.Text);
        Assert.Null(GeminiCatalogQuestionGenerator.MissingBlocks(request, [
            Question("p1", "He asked me where I ___.", "live"), Question("p2", "The window ___ by the children yesterday.", "broke")]));
    }
}
