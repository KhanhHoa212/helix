using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services;

/// <summary>The two AI practice sets written by DeepSeek: what is asked, how the answer is read and checked, and what a student sees when it fails.</summary>
public class DeepSeekPracticeQuestionGeneratorTests
{
    private const string Key = "sk-test-key-0123456789";
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static string QuestionsJson(int count = 5, bool wrapped = true, Func<int, object>? make = null)
    {
        var questions = Enumerable.Range(1, count).Select(n => make?.Invoke(n) ?? new
        {
            id = $"q_{n}", mistakeId = (string?)null, grammarRuleTag = "rule", skillAreaName = "Grammar", type = "SingleChoice", prompt = $"Question {n}?",
            options = new[] { new { id = "A", content = "one" }, new { id = "B", content = "two" }, new { id = "C", content = "three" }, new { id = "D", content = "four" } },
            acceptedAnswers = new[] { "B" }, explanation = "Because two.",
        }).ToList();
        return wrapped ? JsonSerializer.Serialize(new { questions }, Web) : JsonSerializer.Serialize(questions, Web);
    }

    private static HttpResponseMessage Ok(string content, string finish = "stop") => new(HttpStatusCode.OK)
    {
        Content = new StringContent(JsonSerializer.Serialize(new { choices = new[] { new { finish_reason = finish, message = new { role = "assistant", content } } } }), Encoding.UTF8, "application/json"),
    };

    private sealed class Responder(Func<HttpRequestMessage, string, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Request, string Body)> Calls { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
            Calls.Add((request, body));
            return respond(request, body);
        }
    }

    private sealed class Logs : ILogger<DeepSeekPracticeQuestionGenerator>
    {
        public List<string> Messages { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Messages.Add(formatter(state, exception) + (exception is null ? "" : " " + exception));
    }

    private static (DeepSeekPracticeQuestionGenerator Generator, Responder Handler, Logs Log) Create(
        Func<HttpRequestMessage, string, HttpResponseMessage> respond, string apiKey = Key)
    {
        var handler = new Responder(respond);
        var log = new Logs();
        var options = Options.Create(new DeepSeekOptions
        {
            ApiKey = apiKey, Model = "deepseek-flash", BaseUrl = "https://api.deepseek.com", TransientRetryCount = 0, TransientRetryDelayMilliseconds = 0,
        });
        return (new DeepSeekPracticeQuestionGenerator(new HttpClient(handler), options, log), handler, log);
    }

    private static StudentAiContextSummaryDto Student(params StudentSkillLevelDto[] levels) => new(
        EffectiveCefrLevel: "A1", EffectiveCourseLevel: "Beginner", LearningGoals: ["Travel"], DeviceAvailability: ["Laptop"],
        StrongestSkill: null, WeakestSkill: null, ActiveWeaknesses: ["Past tense"], LastMentorFeedback: null, SkillLevels: levels);

    private static StudentSkillLevelDto Grammar(string band) =>
        new("Grammar", band, null, "Developing", 0.8m, 0.4m, "Placement", new DateTimeOffset(2026, 11, 18, 9, 0, 0, TimeSpan.Zero));

    private static readonly AiRecordedMistakeItem[] Mistakes =
    [
        new() { Id = "m1", MistakeType = "Grammar", OriginalExcerpt = "I am agree", CorrectedExcerpt = "I agree", Explanation = "No 'am'.", GrammarRuleTag = "be-verb" },
        new() { Id = "m2", MistakeType = "Vocabulary", OriginalExcerpt = "make a photo", CorrectedExcerpt = "take a photo", Explanation = "take.", GrammarRuleTag = "collocation" },
    ];

    // ---- what is sent

    [Fact]
    public async Task ASkillSet_AsksForAJsonObjectWithTheSharedPromptAndTheSkillLevel()
    {
        var (generator, handler, _) = Create((_, _) => Ok(QuestionsJson()));
        var student = Student(Grammar("B2"));

        var questions = await generator.GenerateSkillWorkoutAsync(student, "Grammar");

        Assert.Equal(5, questions.Count);
        var (request, body) = Assert.Single(handler.Calls);
        Assert.Equal("https://api.deepseek.com/chat/completions", request.RequestUri!.ToString());
        Assert.Equal(("Bearer", Key), (request.Headers.Authorization!.Scheme, request.Headers.Authorization.Parameter));
        using var json = JsonDocument.Parse(body);
        var root = json.RootElement;
        Assert.Equal("deepseek-flash", root.GetProperty("model").GetString());
        Assert.Equal("json_object", root.GetProperty("response_format").GetProperty("type").GetString());
        Assert.Equal("disabled", root.GetProperty("thinking").GetProperty("type").GetString());
        Assert.Equal(0.3, root.GetProperty("temperature").GetDouble());
        Assert.True(root.GetProperty("max_tokens").GetInt32() <= 8000);
        var prompt = root.GetProperty("messages")[0].GetProperty("content").GetString()!;
        // The very text Gemini is given, then the way the answer is asked for.
        Assert.StartsWith(PracticePrompts.SkillWorkout(student, "Grammar"), prompt);
        Assert.Contains("Grammar: B2 (question level, measured 2026-11-18)", prompt);
        Assert.Contains("JSON object", prompt);
        Assert.Contains("\"questions\"", prompt);
        // Only DeepSeek is told to hold the stated level: without it a learner measured at C1 was given B1 questions.
        Assert.Contains("Match the difficulty to the level stated above", prompt);
        Assert.DoesNotContain(Key, body);
    }

    [Fact]
    public async Task AMistakeSet_SendsTheMistakesAndAsksForTheirIds()
    {
        var (generator, handler, _) = Create((_, _) => Ok(QuestionsJson()));
        var student = Student(Grammar("B2"));

        await generator.GenerateMistakeWorkoutAsync(student, "direct_errors", Mistakes);

        using var json = JsonDocument.Parse(handler.Calls[0].Body);
        var prompt = json.RootElement.GetProperty("messages")[0].GetProperty("content").GetString()!;
        Assert.StartsWith(PracticePrompts.MistakeWorkout(student, "direct_errors", Mistakes), prompt);
        Assert.Contains("[ID: m1]", prompt);
        Assert.Contains("\"mistakeId\"", prompt);
        Assert.Contains("JSON object", prompt);
    }

    [Fact]
    public async Task ThinkingCanBeTurnedOn_ByTheOption()
    {
        var handler = new Responder((_, _) => Ok(QuestionsJson()));
        var generator = new DeepSeekPracticeQuestionGenerator(new HttpClient(handler),
            Options.Create(new DeepSeekOptions { ApiKey = Key, PracticeThinking = true }), new Logs());

        await generator.GenerateSkillWorkoutAsync(Student(), "Grammar");

        using var json = JsonDocument.Parse(handler.Calls[0].Body);
        Assert.Equal("enabled", json.RootElement.GetProperty("thinking").GetProperty("type").GetString());
        Assert.False(json.RootElement.TryGetProperty("temperature", out _));
    }

    // ---- what is read

    [Fact]
    public async Task ABareArray_IsAcceptedToo()
    {
        var (generator, _, _) = Create((_, _) => Ok(QuestionsJson(wrapped: false)));

        Assert.Equal(5, (await generator.GenerateSkillWorkoutAsync(Student(), "Grammar")).Count);
    }

    [Fact]
    public async Task AMistakeSet_KeepsTheMistakeEachQuestionNames()
    {
        var (generator, _, _) = Create((_, _) => Ok(QuestionsJson(make: n => new
        {
            id = $"q_{n}", mistakeId = n == 1 ? "m2" : null, grammarRuleTag = "rule", skillAreaName = "Vocabulary", type = "multiple_choice", prompt = $"Q{n}?",
            options = new[] { new { id = "A", content = "one" }, new { id = "B", content = "two" }, new { id = "C", content = "three" }, new { id = "D", content = "four" } },
            acceptedAnswers = new[] { "C" }, explanation = "Because.",
        })));

        var questions = await generator.GenerateMistakeWorkoutAsync(Student(), "adaptive_mix", Mistakes);

        Assert.Equal("m2", questions[0].MistakeId);
        Assert.Null(questions[1].MistakeId);
        Assert.All(questions, q => Assert.Equal("SingleChoice", q.Type));
    }

    // ---- an answer that cannot be used

    public static IEnumerable<object[]> Unusable()
    {
        yield return ["not json at all"];
        yield return ["{\"answer\":\"no questions here\"}"];
        yield return ["{\"questions\":\"text\"}"];
        yield return [QuestionsJson(count: 4)];
        yield return [QuestionsJson(make: n => new { id = $"q_{n}", skillAreaName = "Grammar", prompt = "Q?", options = new[] { new { id = "A", content = "x" } }, acceptedAnswers = new[] { "A" }, explanation = "e" })];
    }

    [Theory]
    [MemberData(nameof(Unusable))]
    public async Task AnUnusableAnswer_IsAskedForOnceMore_ThenReportedAsInvalid(string content)
    {
        var (generator, handler, _) = Create((_, _) => Ok(content));

        var error = await Assert.ThrowsAsync<ConflictException>(() => generator.GenerateSkillWorkoutAsync(Student(), "Grammar"));

        Assert.Equal("Dịch vụ AI không trả về kết quả hợp lệ. Vui lòng thử lại.", error.Message);
        Assert.Equal(2, handler.Calls.Count);
    }

    [Fact]
    public async Task AnUnusableAnswerThenAGoodOne_Succeeds()
    {
        var replies = new Queue<string>(["{\"questions\":[]}", QuestionsJson()]);
        var (generator, handler, _) = Create((_, _) => Ok(replies.Dequeue()));

        Assert.Equal(5, (await generator.GenerateSkillWorkoutAsync(Student(), "Grammar")).Count);
        Assert.Equal(2, handler.Calls.Count);
    }

    [Fact]
    public async Task AnAnswerThatWasCutOff_IsTreatedLikeAnUnusableOne()
    {
        var (generator, handler, _) = Create((_, _) => Ok(QuestionsJson(), finish: "length"));

        await Assert.ThrowsAsync<ConflictException>(() => generator.GenerateSkillWorkoutAsync(Student(), "Grammar"));
        Assert.Equal(2, handler.Calls.Count);
    }

    [Fact]
    public async Task AMistakeTheStudentNeverMade_IsNotAccepted()
    {
        var (generator, handler, _) = Create((_, _) => Ok(QuestionsJson(make: n => new
        {
            id = $"q_{n}", mistakeId = "invented", grammarRuleTag = "r", skillAreaName = "Grammar", type = "SingleChoice", prompt = "Q?",
            options = new[] { new { id = "A", content = "one" }, new { id = "B", content = "two" }, new { id = "C", content = "three" }, new { id = "D", content = "four" } },
            acceptedAnswers = new[] { "A" }, explanation = "e",
        })));

        await Assert.ThrowsAsync<ConflictException>(() => generator.GenerateMistakeWorkoutAsync(Student(), "adaptive_mix", Mistakes));
        Assert.Equal(2, handler.Calls.Count);
    }

    // ---- when the provider fails: the same kind of message as Gemini, and the request goes out once

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, typeof(ConflictException), "Không thể kết nối với dịch vụ AI. Vui lòng liên hệ quản trị viên.")]
    [InlineData(HttpStatusCode.Forbidden, typeof(ConflictException), "Không thể kết nối với dịch vụ AI. Vui lòng liên hệ quản trị viên.")]
    [InlineData(HttpStatusCode.PaymentRequired, typeof(ConflictException), "Dịch vụ AI tạm thời hết hạn mức. Vui lòng liên hệ quản trị viên.")]
    [InlineData(HttpStatusCode.InternalServerError, typeof(ConflictException), "Hệ thống AI đang quá tải lượt truy cập (High Demand). Vui lòng thử lại sau giây lát.")]
    [InlineData(HttpStatusCode.BadGateway, typeof(ConflictException), "Hệ thống AI đang quá tải lượt truy cập (High Demand). Vui lòng thử lại sau giây lát.")]
    [InlineData(HttpStatusCode.NotFound, typeof(ConflictException), "Dịch vụ AI hiện không khả dụng. Vui lòng thử lại sau.")]
    [InlineData(HttpStatusCode.TooManyRequests, typeof(AiQuotaExceededException), "AI đang nhận quá nhiều yêu cầu. Bạn đợi khoảng một phút rồi thử lại nhé.")]
    public async Task AProviderFailure_ReachesTheStudentAsTheMessageGeminiWouldHaveGiven(HttpStatusCode status, Type expected, string message)
    {
        var (generator, handler, _) = Create((_, _) => new HttpResponseMessage(status) { Content = new StringContent("{\"error\":\"the provider echoed: Student said I am agree\"}") });

        var error = await Assert.ThrowsAsync(expected, () => generator.GenerateSkillWorkoutAsync(Student(), "Grammar"));

        Assert.Equal(message, error.Message);
        Assert.Single(handler.Calls);
        if (error is AiQuotaExceededException quota) Assert.Equal(AiQuotaExceededException.RateLimitCode, quota.Code);
        // The body the provider sent back can echo the request, so it is never part of the message.
        Assert.DoesNotContain("Student said", error.Message);
    }

    [Fact]
    public async Task WithoutAKey_NothingIsSent_AndTheMessageSaysItIsNotConfigured()
    {
        var (generator, handler, _) = Create((_, _) => Ok(QuestionsJson()), apiKey: "");

        var error = await Assert.ThrowsAsync<ConflictException>(() => generator.GenerateSkillWorkoutAsync(Student(), "Grammar"));

        Assert.Equal("Dịch vụ AI chưa được cấu hình API Key. Vui lòng liên hệ quản trị viên.", error.Message);
        Assert.Empty(handler.Calls);
    }

    [Fact]
    public async Task ATimeout_IsReportedAsOne_ButTheCallersOwnCancellationIsNot()
    {
        var (slow, _, _) = Create((_, _) => throw new TaskCanceledException("the request timed out"));
        var timeout = await Assert.ThrowsAsync<ConflictException>(() => slow.GenerateSkillWorkoutAsync(Student(), "Grammar"));
        Assert.Contains("Timeout", timeout.Message);

        var (generator, _, _) = Create((_, _) => Ok(QuestionsJson()));
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => generator.GenerateSkillWorkoutAsync(Student(), "Grammar", cancelled.Token));
    }

    [Fact]
    public async Task Logs_NeverHoldTheKeyTheRequestOrTheReply()
    {
        var (generator, _, log) = Create((_, _) => Ok("{\"questions\":[],\"note\":\"Student said I am agree\"}"));

        await Assert.ThrowsAsync<ConflictException>(() => generator.GenerateMistakeWorkoutAsync(Student(Grammar("B2")), "adaptive_mix", Mistakes));

        Assert.NotEmpty(log.Messages);
        Assert.All(log.Messages, message =>
        {
            Assert.DoesNotContain(Key, message);
            Assert.DoesNotContain("I am agree", message);
            Assert.DoesNotContain("Past tense", message);
            Assert.DoesNotContain("Travel", message);
        });
    }
}
