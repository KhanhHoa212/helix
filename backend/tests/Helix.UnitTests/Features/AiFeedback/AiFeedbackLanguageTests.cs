using Helix.Application.Features.AiFeedback;
using Helix.Application.Features.AiFeedback.Commands.ReEvaluateSubmissionAiFeedback;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.Commands.SaveExercise;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Infrastructure.Services;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class AiFeedbackLanguageTests
{
    [Theory]
    [InlineData("vi", "vi")]
    [InlineData("en", "en")]
    [InlineData("EN", "en")]
    [InlineData("  Vi ", "vi")]
    [InlineData(null, "vi")]
    [InlineData("", "vi")]
    [InlineData("fr", "vi")]
    public void Normalize_Input_ReturnsSupportedCodeOrDefault(string? input, string expected) =>
        Assert.Equal(expected, AiFeedbackLanguages.Normalize(input));

    [Theory]
    [InlineData("vi", true)]
    [InlineData("En", true)]
    [InlineData("fr", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsSupported_Input_ReturnsExpected(string? input, bool expected) =>
        Assert.Equal(expected, AiFeedbackLanguages.IsSupported(input));

    [Theory]
    [InlineData("vi")]
    [InlineData("en")]
    [InlineData(null)]
    public void ChoiceExplanationSystem_AnyLanguage_RequiresVietnameseOutput(string? language)
    {
        var prompt = AiFeedbackPrompts.ChoiceExplanationSystem("SingleChoice", "Grammar", null, language);

        Assert.Contains("VIETNAMESE (Tiếng Việt)", prompt);
        Assert.Contains("NEVER write the explanation in English", prompt);
    }

    [Fact]
    public void ChoiceExplanationSystem_SingleChoice_RequiresTranslationAnalysisAndStyleExample()
    {
        var prompt = AiFeedbackPrompts.ChoiceExplanationSystem("SingleChoice", "Grammar", null, "vi");

        Assert.Contains("translation:", prompt);
        Assert.Contains("full, natural VIETNAMESE translation", prompt);
        Assert.Contains("at most 70 words", prompt);
        Assert.Contains("Do đó chọn (X) word.", prompt);
        Assert.Contains("word: nghĩa tiếng Việt", prompt);
        // The user's style example.
        Assert.Contains("Tập đoàn Image Horizon sáng nay đã thông báo", prompt);
        Assert.Contains("Do đó chọn (C) replace.", prompt);
        Assert.Contains("account: giải thích (phải đi với for: account for).", prompt);
        Assert.Contains("NEVER change or suggest a different correct answer", prompt);
        Assert.Contains("Do NOT include student names", prompt);
    }

    [Fact]
    public void ChoiceExplanationSystem_TrueFalse_EndsWithTrueOrFalseVerdictAndHasNoWrongOptionList()
    {
        var prompt = AiFeedbackPrompts.ChoiceExplanationSystem("TrueFalse", "Reading", null, "vi");

        Assert.Contains("Do đó đáp án là Đúng.", prompt);
        Assert.Contains("Do đó đáp án là Sai.", prompt);
        Assert.Contains("no wrong options for a True/False", prompt);
    }

    [Fact]
    public void ChoiceExplanationSchema_RequiresTranslationAndExplanation()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(AiFeedbackPrompts.ChoiceExplanationSchema(["A", "B"]));
        using var doc = System.Text.Json.JsonDocument.Parse(json);
        var props = doc.RootElement.GetProperty("properties");
        var required = doc.RootElement.GetProperty("required").EnumerateArray().Select(e => e.GetString()).ToList();

        Assert.True(props.TryGetProperty("translation", out _));
        Assert.True(props.TryGetProperty("explanation", out _));
        Assert.True(props.GetProperty("incorrectOptionExplanations").GetProperty("properties").TryGetProperty("B", out _));
        Assert.Contains("translation", required);
        Assert.Contains("explanation", required);
        Assert.Contains("incorrectOptionExplanations", required);
    }

    [Fact]
    public void ChoiceExplanationSchema_NoWrongOptions_OmitsIncorrectOptionExplanations()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(AiFeedbackPrompts.ChoiceExplanationSchema([]));

        Assert.Contains("\"translation\"", json);
        Assert.DoesNotContain("incorrectOptionExplanations", json);
    }

    [Fact]
    public void QuestionExplanationDto_StoredJsonWithoutTranslation_StillDeserializes()
    {
        var dto = System.Text.Json.JsonSerializer.Deserialize<Helix.Application.Features.AiFeedback.DTOs.QuestionExplanationDto>(
            "{\"explanation\":\"x\"}",
            new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true });

        Assert.NotNull(dto);
        Assert.Null(dto!.Translation);
    }

    [Fact]
    public void OpenExplanationSystem_LanguageSwitch_ChangesLanguageRequirement()
    {
        var vi = AiFeedbackPrompts.OpenExplanationSystem("Writing", null, "vi");
        var en = AiFeedbackPrompts.OpenExplanationSystem("Writing", null, "en");

        Assert.Contains("VIETNAMESE (Tiếng Việt)", vi);
        Assert.Contains("in Vietnamese", vi);
        Assert.Contains("professional ENGLISH", en);
        Assert.DoesNotContain("Vietnamese", en);
    }

    [Fact]
    public void EssaySystem_AnyLanguage_IsVietnameseAndAsksForVerbatimErrors()
    {
        foreach (var language in new[] { "vi", "en", null })
        {
            var prompt = AiFeedbackPrompts.EssaySystem("Writing", language);

            Assert.Contains("VIETNAMESE (Tiếng Việt)", prompt);
            Assert.Contains("at most 8 MOST IMPORTANT", prompt);
            Assert.Contains("copied verbatim", prompt);
            Assert.Contains("criteria", prompt);
        }
    }

    [Fact]
    public void EssaySchema_RequiresErrorsAndCriteria()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(AiFeedbackPrompts.EssaySchema());

        Assert.Contains("\"errors\"", json);
        Assert.Contains("\"original\"", json);
        Assert.Contains("\"criteria\"", json);
        Assert.Contains("\"organization\"", json);
    }

    private static Helix.Application.Features.AiFeedback.DTOs.EssaySubmissionFeedbackDto Essay(
        int errors, int listItems, int itemChars) =>
        new(
            SuggestedPoints: 5m,
            EvaluationSummary: new string('s', itemChars),
            GrammarIssues: Enumerable.Repeat(new string('g', itemChars), listItems).ToList(),
            VocabularyNotes: Enumerable.Repeat("v", listItems).ToList(),
            Strengths: Enumerable.Repeat("s", listItems).ToList(),
            Improvements: Enumerable.Repeat("i", listItems).ToList(),
            ContentAnalysis: null,
            Errors: Enumerable.Range(0, errors)
                .Select(i => new Helix.Application.Features.AiFeedback.DTOs.EssayErrorDto($"orig{i}", "fix", new string('e', itemChars)))
                .ToList(),
            Criteria: new Helix.Application.Features.AiFeedback.DTOs.EssayCriteriaDto("Tốt", "4 lỗi", "Khá", "Tốt"));

    [Fact]
    public void LimitEssayResult_MoreThanEightErrors_KeepsEight()
    {
        var limited = AiFeedbackPrompts.LimitEssayResult(Essay(12, 3, 10));

        Assert.Equal(8, limited.Errors!.Count);
        Assert.Equal("orig0", limited.Errors[0].Original);
    }

    [Fact]
    public void LimitEssayResult_LongListsAndItems_AreBoundedToApprovalLimits()
    {
        var limited = AiFeedbackPrompts.LimitEssayResult(Essay(1, 40, 900));

        Assert.Equal(15, limited.GrammarIssues.Count);
        Assert.Equal(15, limited.Strengths.Count);
        Assert.All(limited.GrammarIssues, item => Assert.Equal(500, item.Length));
        Assert.Equal(500, limited.EvaluationSummary.Length);
        Assert.Equal(500, limited.Errors![0].Explanation.Length);
        Assert.Equal("4 lỗi", limited.Criteria!.Grammar);
    }

    [Fact]
    public void LimitEssayResult_NullErrorsAndCriteria_StayNull()
    {
        var plain = Essay(0, 1, 5) with { Errors = null, Criteria = null };

        var limited = AiFeedbackPrompts.LimitEssayResult(plain);

        Assert.Null(limited.Errors);
        Assert.Null(limited.Criteria);
    }

    [Fact]
    public void ApproveValidator_OverallFeedbackLength_Allows8000Rejects8001()
    {
        var validator = new Helix.Application.Features.AiFeedback.Commands.ApproveSubmissionAiFeedback.ApproveSubmissionAiFeedbackCommandValidator();
        Helix.Application.Features.AiFeedback.Commands.ApproveSubmissionAiFeedback.ApproveSubmissionAiFeedbackCommand With(int length) =>
            new(1, new string('a', length), [], DateTimeOffset.UtcNow);

        Assert.True(validator.Validate(With(8000)).IsValid);
        Assert.False(validator.Validate(With(8001)).IsValid);
    }

    [Fact]
    public void ReEvaluateValidator_UnsupportedLanguage_Fails()
    {
        var validator = new ReEvaluateSubmissionAiFeedbackCommandValidator();

        Assert.False(validator.Validate(new ReEvaluateSubmissionAiFeedbackCommand(1, "fr")).IsValid);
        Assert.False(validator.Validate(new ReEvaluateSubmissionAiFeedbackCommand(0, "en")).IsValid);
        Assert.True(validator.Validate(new ReEvaluateSubmissionAiFeedbackCommand(1, "en")).IsValid);
        Assert.True(validator.Validate(new ReEvaluateSubmissionAiFeedbackCommand(1)).IsValid);
    }

    [Fact]
    public void SaveExerciseValidator_DraftLanguage_AcceptsNullViEnRejectsOthers()
    {
        var validator = new SaveExerciseCommandValidator();
        SaveExerciseCommand With(string? language) =>
            new(1, DateTimeOffset.UtcNow, new ExerciseDraftDto([], [], "", null, language), false);

        Assert.True(validator.Validate(With(null)).IsValid);
        Assert.True(validator.Validate(With("vi")).IsValid);
        Assert.True(validator.Validate(With("en")).IsValid);
        Assert.False(validator.Validate(With("fr")).IsValid);
    }

    [Fact]
    public void Draft_LanguageRoundTripsThroughJson_AndLegacyJsonReadsAsNull()
    {
        var draft = new ExerciseDraftDto([], [], "", null, "en");

        var read = ExerciseJson.Draft(ExerciseJson.Write(draft));
        var legacy = ExerciseJson.Draft("{\"questions\":[],\"reviewedPages\":[],\"coverageNotes\":\"\"}");

        Assert.Equal("en", read.AiFeedbackLanguage);
        Assert.Null(legacy.AiFeedbackLanguage);
    }

    [Fact]
    public void QuestionHasher_LanguageOnlyChange_DoesNotChangeQuestionHash()
    {
        var question = new ExerciseQuestionDto("q1", "SingleChoice", "P", "C",
            [new("a", "A")], ["a"], 1m, 1);
        var vi = new ExerciseDraftDto([question], [], "", null, "vi");
        var en = vi with { AiFeedbackLanguage = "en" };

        Assert.Equal(
            QuestionHasher.ComputeHash(vi.Questions[0]),
            QuestionHasher.ComputeHash(en.Questions[0]));
    }

    [Fact]
    public void ComposeOverallFeedback_SeveralEssays_LabelsByQuestionOrderWithoutIds()
    {
        var questions = new List<ExerciseQuestionDto>
        {
            new("zz-1", "SingleChoice", "P", "C", [new("a", "A")], ["a"], 1m, 1),
            new("zz-2", "Essay", "P", "C", [], [], 5m, 1),
            new("zz-3", "Essay", "P", "C", [], [], 5m, 1)
        };
        var results = new List<Helix.Application.Features.AiFeedback.DTOs.EssayQuestionResultDto>
        {
            new("zz-3", 1m, 5m, "Bài hai.", [], [], [], []),
            new("zz-2", 2m, 5m, "Bài một.", [], [], [], [])
        };

        var overall = Helix.Application.Features.AiFeedback.Commands.EvaluateSubmissionEssayAi
            .EvaluateSubmissionEssayAiCommandHandler.ComposeOverallFeedback(results, questions);

        Assert.Equal("Câu 2: Bài một.\n\nCâu 3: Bài hai.", overall);
        Assert.DoesNotContain("zz-", overall);
    }

    [Fact]
    public void EssayErrorLocator_ShortWordMatchesWholeWordOnly_AndOrdersByPosition()
    {
        const string studentAnswer = "I love my hometown yesser, i like you!";
        var errors = new List<Helix.Application.Features.AiFeedback.DTOs.EssayErrorDto>
        {
            new("i", "I", "Viết hoa đại từ nhân xưng 'I'."),
            new("yesser", "yes sir", "Lỗi chính tả.")
        };

        var located = Helix.Application.Features.AiFeedback.Helpers.EssayErrorLocator.Locate(studentAnswer, errors)!;

        Assert.Equal(2, located.Count);
        Assert.Equal("yesser", located[0].Original);
        Assert.Equal(studentAnswer.IndexOf("yesser", StringComparison.Ordinal), located[0].StartIndex);
        Assert.Equal("i", located[1].Original);
        var expectedI = studentAnswer.IndexOf(" i ", StringComparison.Ordinal) + 1;
        Assert.Equal(expectedI, located[1].StartIndex);
        Assert.Equal(expectedI + 1, located[1].EndIndex);
    }
}
