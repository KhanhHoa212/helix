using System.Reflection;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Helix.API.Controllers;
using Helix.API.Extensions;
using Helix.API.Services;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using MediatR;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantControllerTests
{
    private static MethodInfo Action(string name) =>
        typeof(ClassAssistantController).GetMethod(name, BindingFlags.Public | BindingFlags.Instance)!;

    [Fact]
    public void Controller_UsesClassAssistantRouteAndRequiresAdminOrCoordinator()
    {
        // BaseApiController contributes its own "api/[controller]" route, so read this type's attributes only.
        var routes = typeof(ClassAssistantController).GetCustomAttributes<RouteAttribute>(inherit: false).ToList();
        Assert.Contains(routes, route => route.Template == "api/class-assistant");

        var authorize = typeof(ClassAssistantController).GetCustomAttributes<AuthorizeAttribute>(inherit: false).Single();
        Assert.Equal($"{Roles.Admin},{Roles.Coordinator}", authorize.Roles);
        Assert.True(typeof(BaseApiController).IsAssignableFrom(typeof(ClassAssistantController)));
    }

    [Fact]
    public void SendMessage_IsRateLimitedByAiAssistantPolicy()
    {
        var attribute = Action(nameof(ClassAssistantController.SendMessage)).GetCustomAttribute<EnableRateLimitingAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal(RateLimitingPolicies.AiAssistant, attribute.PolicyName);
        Assert.Equal("AiAssistantRateLimit", RateLimitingPolicies.AiAssistant);
    }

    [Fact]
    public void OnlyTheMessageEndpointReachesGeminiSoOnlyItIsRateLimited()
    {
        var limited = typeof(ClassAssistantController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(method => method.GetCustomAttribute<EnableRateLimitingAttribute>() is not null)
            .Select(method => method.Name);

        Assert.Equal(
            new[] { nameof(ClassAssistantController.SendMessage), nameof(ClassAssistantController.SendMessageStream) }.Order(),
            limited.Order());
    }

    [Theory]
    [InlineData(nameof(ClassAssistantController.GetStats))]
    [InlineData(nameof(ClassAssistantController.GetReport))]
    [InlineData(nameof(ClassAssistantController.GetReportUsers))]
    public void AdminReports_RequireAdminOnlyPolicy(string action)
    {
        var authorize = Action(action).GetCustomAttribute<AuthorizeAttribute>();

        Assert.NotNull(authorize);
        Assert.Equal(Policies.AdminOnly, authorize.Policy);
    }

    [Theory]
    [InlineData(nameof(ClassAssistantController.SendMessage), typeof(HttpPostAttribute), "messages")]
    [InlineData(nameof(ClassAssistantController.SendMessageStream), typeof(HttpPostAttribute), "messages/stream")]
    [InlineData(nameof(ClassAssistantController.UpdateDraft), typeof(HttpPutAttribute), "conversations/{id:long}/draft")]
    [InlineData(nameof(ClassAssistantController.ConfirmDraft), typeof(HttpPostAttribute), "conversations/{id:long}/confirm")]
    [InlineData(nameof(ClassAssistantController.ConfirmProgramDraft), typeof(HttpPostAttribute), "conversations/{id:long}/confirm-program")]
    [InlineData(nameof(ClassAssistantController.ConfirmCourseDraft), typeof(HttpPostAttribute), "conversations/{id:long}/confirm-course")]
    [InlineData(nameof(ClassAssistantController.GetConversations), typeof(HttpGetAttribute), "conversations")]
    [InlineData(nameof(ClassAssistantController.GetConversation), typeof(HttpGetAttribute), "conversations/{id:long}")]
    [InlineData(nameof(ClassAssistantController.GetMentorOptions), typeof(HttpGetAttribute), "conversations/{id:long}/mentor-options")]
    [InlineData(nameof(ClassAssistantController.DeleteConversation), typeof(HttpDeleteAttribute), "conversations/{id:long}")]
    [InlineData(nameof(ClassAssistantController.SetFeedback), typeof(HttpPutAttribute), "messages/{id:long}/feedback")]
    [InlineData(nameof(ClassAssistantController.GetStats), typeof(HttpGetAttribute), "stats")]
    [InlineData(nameof(ClassAssistantController.GetReport), typeof(HttpGetAttribute), "report")]
    [InlineData(nameof(ClassAssistantController.GetReportUsers), typeof(HttpGetAttribute), "report/users")]
    public void Endpoint_UsesTheAgreedVerbAndRoute(string action, Type verb, string template)
    {
        var attribute = (HttpMethodAttribute)Action(action).GetCustomAttribute(verb)!;

        Assert.NotNull(attribute);
        Assert.Equal(template, attribute.Template);
    }

    [Fact]
    public void SendMessageStream_IsRateLimitedLikeTheOtherMessageEndpoint()
    {
        var attribute = Action(nameof(ClassAssistantController.SendMessageStream)).GetCustomAttribute<EnableRateLimitingAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal(RateLimitingPolicies.AiAssistant, attribute.PolicyName);
    }

    private static readonly SendClassAssistantMessageCommand StreamCommand = new(null, Guid.NewGuid(), "tạo lớp IELTS cho cô Nguyễn Thị Lan", "vi");

    private static ClassAssistantTurnDto SampleTurn() => new(
        7, new DateTimeOffset(2026, 12, 3, 1, 0, 0, TimeSpan.Zero),
        new ClassAssistantMessageDto(1, AssistantMessageRole.User, AssistantMessageKind.Text, "hi", null, null, null,
            new DateTimeOffset(2026, 12, 3, 1, 0, 0, TimeSpan.Zero), StreamCommand.ClientMessageId),
        new ClassAssistantMessageDto(2, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "hello", null, null, null,
            new DateTimeOffset(2026, 12, 3, 1, 0, 1, TimeSpan.Zero), null),
        AssistantConversationStatus.Drafting);

    private sealed class StreamHarness
    {
        public Mock<ISender> Sender { get; } = new();
        public AssistantTurnProgressRelay Relay { get; } = new();
        public MemoryStream Body { get; } = new();
        public DefaultHttpContext Http { get; } = new();
        public ClassAssistantController Controller { get; }

        public StreamHarness()
        {
            var services = new ServiceCollection();
            services.AddOptions();
            // The same enum handling as Program.cs: enums go out as their names.
            services.Configure<Microsoft.AspNetCore.Mvc.JsonOptions>(options =>
                options.JsonSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()));
            Http.RequestServices = services.BuildServiceProvider();
            Http.Response.Body = Body;
            Controller = new ClassAssistantController(Sender.Object)
            {
                ControllerContext = new ControllerContext { HttpContext = Http }
            };
        }

        public void SendDoes(Func<CancellationToken, Task<ClassAssistantTurnDto>> action) =>
            Sender.Setup(s => s.Send(It.IsAny<IRequest<ClassAssistantTurnDto>>(), It.IsAny<CancellationToken>()))
                .Returns<IRequest<ClassAssistantTurnDto>, CancellationToken>((_, ct) => action(ct));

        public Task Run(CancellationToken ct = default) =>
            Controller.SendMessageStream(StreamCommand, Relay, NullLogger<ClassAssistantController>.Instance, ct);

        public List<JsonElement> Lines() =>
            Encoding.UTF8.GetString(Body.ToArray()).Split('\n', StringSplitOptions.RemoveEmptyEntries)
                .Select(line => JsonDocument.Parse(line).RootElement.Clone()).ToList();
    }

    [Fact]
    public async Task SendMessageStream_WritesProgressLinesThenOneTurnLine()
    {
        var h = new StreamHarness();
        h.SendDoes(async _ =>
        {
            await h.Relay.ReportAsync(AssistantProgressStep.Thinking(1), default);
            await h.Relay.ReportAsync(AssistantProgressStep.ToolStarted("check_mentor_availability", 1), default);
            await h.Relay.ReportAsync(AssistantProgressStep.ToolStarted("tool with Nguyen Van A in the name", 1), default);
            await h.Relay.ReportAsync(AssistantProgressStep.Saving, default);
            return SampleTurn();
        });

        await h.Run();

        Assert.Equal("application/x-ndjson", h.Http.Response.ContentType);
        Assert.Equal(200, h.Http.Response.StatusCode);
        var lines = h.Lines();
        Assert.Equal(5, lines.Count);
        Assert.Equal(["progress", "progress", "progress", "progress", "turn"], lines.Select(l => l.GetProperty("type").GetString()));
        Assert.Equal("Thinking", lines[0].GetProperty("step").GetString());
        Assert.Equal(1, lines[0].GetProperty("hop").GetInt32());
        Assert.False(lines[0].TryGetProperty("tool", out _));
        Assert.Equal("ToolStarted", lines[1].GetProperty("step").GetString());
        Assert.Equal("check_mentor_availability", lines[1].GetProperty("tool").GetString());
        Assert.Equal("unknown", lines[2].GetProperty("tool").GetString());
        Assert.Equal("Saving", lines[3].GetProperty("step").GetString());
        Assert.False(lines[3].TryGetProperty("hop", out _));
        var turn = lines[4].GetProperty("turn");
        Assert.Equal(7, turn.GetProperty("conversationId").GetInt64());
        Assert.Equal("Assistant", turn.GetProperty("assistantMessage").GetProperty("role").GetString());
        // Progress lines never carry the coordinator's text.
        Assert.DoesNotContain("Nguyễn", string.Join("\n", lines.Take(4).Select(l => l.GetRawText())));
    }

    [Fact]
    public async Task SendMessageStream_WhenNothingWasReported_StillAnswersWithTheTurnLine()
    {
        var h = new StreamHarness();
        h.SendDoes(_ => Task.FromResult(SampleTurn()));

        await h.Run();

        var line = Assert.Single(h.Lines());
        Assert.Equal("turn", line.GetProperty("type").GetString());
        Assert.Equal("application/x-ndjson", h.Http.Response.ContentType);
    }

    [Fact]
    public async Task SendMessageStream_WhenTheCommandFailsBeforeAnyLine_RethrowsForTheExceptionMiddleware()
    {
        var h = new StreamHarness();
        h.SendDoes(_ => Task.FromException<ClassAssistantTurnDto>(new ConflictException("This conversation has ended.", "ASSISTANT_CONVERSATION_COMPLETED")));

        var failure = await Assert.ThrowsAsync<ConflictException>(() => h.Run());

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", failure.Code);
        Assert.Empty(h.Body.ToArray());
        Assert.NotEqual("application/x-ndjson", h.Http.Response.ContentType);
        Assert.False(h.Http.Response.HasStarted);
    }

    [Fact]
    public async Task SendMessageStream_WhenTheCommandFailsAfterTheFirstLine_WritesAnErrorLineWithTheMiddlewareStatusAndCode()
    {
        var h = new StreamHarness();
        h.SendDoes(async _ =>
        {
            await h.Relay.ReportAsync(AssistantProgressStep.Thinking(1), default);
            throw new ConflictException("The conversation changed elsewhere. Reload and try again.", "ASSISTANT_CONVERSATION_CHANGED");
        });

        await h.Run();

        var lines = h.Lines();
        Assert.Equal(2, lines.Count);
        Assert.Equal("progress", lines[0].GetProperty("type").GetString());
        var error = lines[1];
        Assert.Equal("error", error.GetProperty("type").GetString());
        Assert.Equal(409, error.GetProperty("status").GetInt32());
        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.GetProperty("code").GetString());
        Assert.Equal("The conversation changed elsewhere. Reload and try again.", error.GetProperty("message").GetString());
        Assert.Equal(JsonValueKind.Null, error.GetProperty("errors").ValueKind);
    }

    [Fact]
    public async Task SendMessageStream_WhenAnUnexpectedErrorFollowsAProgressLine_ReportsAGenericFiveHundred()
    {
        var h = new StreamHarness();
        h.SendDoes(async _ =>
        {
            await h.Relay.ReportAsync(AssistantProgressStep.Thinking(1), default);
            throw new InvalidOperationException("secret detail");
        });

        await h.Run();

        var error = h.Lines().Last();
        Assert.Equal(500, error.GetProperty("status").GetInt32());
        Assert.DoesNotContain("secret detail", error.GetRawText());
    }

    [Fact]
    public async Task SendMessageStream_WhenTheClientDisconnects_CancelsTheTurnAndWritesNothingMore()
    {
        var h = new StreamHarness();
        using var abort = new CancellationTokenSource();
        CancellationToken seen = default;
        h.SendDoes(async ct =>
        {
            seen = ct;
            await h.Relay.ReportAsync(AssistantProgressStep.Thinking(1), default);
            await abort.CancelAsync();
            await Task.Delay(Timeout.Infinite, ct);
            return SampleTurn();
        });

        await h.Run(abort.Token);

        Assert.True(seen.IsCancellationRequested);
        Assert.All(h.Lines(), line => Assert.Equal("progress", line.GetProperty("type").GetString()));
    }

    [Fact]
    public void AiAssistantPartition_IsPerUserAndFallsBackToTheClientAddress()
    {
        var signedIn = new DefaultHttpContext();
        signedIn.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "5")], "test"));
        var anonymous = new DefaultHttpContext();
        anonymous.Connection.RemoteIpAddress = System.Net.IPAddress.Parse("10.0.0.7");

        Assert.Equal("ai_assistant_user:5", RateLimitingExtensions.CreateAiAssistantPartition(signedIn, 10, 200).PartitionKey);
        Assert.Equal("ai_assistant_ip:10.0.0.7", RateLimitingExtensions.CreateAiAssistantPartition(anonymous, 10, 200).PartitionKey);
    }

    [Fact]
    public void AiSpeakingPartition_KeepsItsOwnKeys()
    {
        var signedIn = new DefaultHttpContext();
        signedIn.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "5")], "test"));

        Assert.Equal("ai_speaking_user:5", RateLimitingExtensions.CreateAiSpeakingPartition(signedIn, 20, 300).PartitionKey);
    }
}
