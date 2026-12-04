using System.Net;
using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Helix.UnitTests.Features.AiPractice;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services;

/// <summary>A practice set a student cannot answer must never leave the generator: it is asked for once more, then refused.</summary>
public class GeminiPracticeSetGuardTests
{
    private static readonly StudentAiContextSummaryDto Student =
        new("B1", "Intermediate", ["Travel"], [], null, null, ["Past Tense"], null);

    private static readonly IReadOnlyList<AiRecordedMistakeItem> Mistakes =
        [new() { Id = "m1", GrammarRuleTag = "past-simple", MistakeType = "Grammar", OriginalExcerpt = "I go", CorrectedExcerpt = "I went" }];

    private static Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateAsync(GeminiPersonalizationService service) =>
        service.GenerateMistakeWorkoutAsync(Student, "adaptive_mix", Mistakes);

    private static string Five(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto> changeFirst) =>
        PracticeReplies.Body(PracticeQuestionValidatorTests.Five(changeFirst));

    /// <summary>A service whose Gemini answers with the given bodies in turn (the last one repeats), counting the calls.</summary>
    private static (GeminiPersonalizationService Service, Func<int> Calls) Service(params string[] bodies)
    {
        var calls = 0;
        var handler = new Responder(() => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(bodies[Math.Min(calls++, bodies.Length - 1)], Encoding.UTF8, "application/json"),
        });
        var service = new GeminiPersonalizationService(new HttpClient(handler),
            Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" }),
            NullLogger<GeminiPersonalizationService>.Instance);
        return (service, () => calls);
    }

    public static TheoryData<string, string> UnusableReplies() => new()
    {
        // The case that would mark every choice wrong on the screen: the answer given as text instead of an option id.
        { "answer given as the option text", Five(q => q with { AcceptedAnswers = ["two 1"] }) },
        { "two correct answers", Five(q => q with { AcceptedAnswers = ["A", "B"] }) },
        { "three options", Five(q => q with { Options = q.Options.Take(3).ToList() }) },
        { "two options saying the same", Five(q => q with { Options = [new("A", "same"), new("B", "Same"), new("C", "x"), new("D", "y")] }) },
        { "no explanation", Five(q => q with { Explanation = " " }) },
        { "four questions", PracticeReplies.Body(PracticeQuestionValidatorTests.Five().Take(4)) },
        { "an empty list", PracticeReplies.Body("[]") },
        { "cut-off JSON", PracticeReplies.Body("[{\"id\":\"q_1\",\"prompt\":\"Choose") },
    };

    [Theory]
    [MemberData(nameof(UnusableReplies))]
    public async Task GenerateMistakeWorkout_UnusableTwice_IsRefusedAfterTwoCalls(string why, string reply)
    {
        var (service, calls) = Service(reply);

        var error = await Assert.ThrowsAsync<ConflictException>(() => GenerateAsync(service));

        Assert.Equal("Dịch vụ AI không trả về kết quả hợp lệ. Vui lòng thử lại.", error.Message);
        Assert.True(calls() == 2, $"{why}: expected 2 calls, made {calls()}");
    }

    [Fact]
    public async Task GenerateMistakeWorkout_UnusableThenUsable_ReturnsTheUsableSet()
    {
        var (service, calls) = Service(Five(q => q with { AcceptedAnswers = ["E"] }), PracticeReplies.Usable);

        var questions = await GenerateAsync(service);

        Assert.Equal(5, questions.Count);
        Assert.All(questions, q => Assert.Contains(q.AcceptedAnswers.Single(), q.Options.Select(o => o.Id)));
        Assert.Equal(2, calls());
    }

    [Fact]
    public async Task GenerateMistakeWorkout_ReturnsTheCleanedSet()
    {
        var (service, calls) = Service(Five(q => q with { AcceptedAnswers = [" b "], Type = "multiple_choice" }));

        var questions = await GenerateAsync(service);

        Assert.Equal(["B"], questions[0].AcceptedAnswers);
        Assert.Equal("SingleChoice", questions[0].Type);
        Assert.Equal(1, calls());
    }

    [Fact]
    public async Task GenerateMistakeWorkout_KeepsASentMistake_AndReadsTheWordNullAsNone()
    {
        var (service, _) = Service(PracticeReplies.Body(
            PracticeQuestionValidatorTests.Five().Select((q, i) => q with { MistakeId = i == 0 ? "m1" : "null" })));

        var questions = await service.GenerateMistakeWorkoutAsync(Student, "adaptive_mix", Mistakes);

        Assert.Equal("m1", questions[0].MistakeId);
        Assert.All(questions.Skip(1), q => Assert.Null(q.MistakeId));
    }

    [Fact]
    public async Task GenerateMistakeWorkout_NamingAMistakeThatWasNotSent_IsRefused()
    {
        var (service, calls) = Service(Five(q => q with { MistakeId = "invented" }));

        await Assert.ThrowsAsync<ConflictException>(() => service.GenerateMistakeWorkoutAsync(Student, "adaptive_mix", Mistakes));

        Assert.Equal(2, calls());
    }

    [Fact]
    public async Task GenerateMistakeWorkout_ARefusedRequest_IsNotAskedAgainByTheShapeCheck()
    {
        var calls = 0;
        var service = new GeminiPersonalizationService(new HttpClient(new Responder(() =>
            {
                calls++;
                return new HttpResponseMessage(HttpStatusCode.BadRequest) { Content = new StringContent("{}") };
            })),
            Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" }),
            NullLogger<GeminiPersonalizationService>.Instance);

        await Assert.ThrowsAsync<ConflictException>(() => GenerateAsync(service));

        Assert.Equal(1, calls);
    }

    private sealed class Responder(Func<HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(respond());
    }
}
