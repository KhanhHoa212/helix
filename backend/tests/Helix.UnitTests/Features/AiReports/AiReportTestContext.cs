using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Options;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiReports;

/// <summary>In-memory fixture for the AI report handlers. The clock is 2026-12-04T03:00Z, which is 10:00 in Vietnam.</summary>
internal sealed class AiReportTestContext
{
    public const long ActorId = 5;
    public static readonly DateTime Now = new(2026, 12, 4, 3, 0, 0, DateTimeKind.Utc);
    public static readonly DateOnly Today = new(2026, 12, 4);

    public Mock<IApplicationDbContext> Context = new();
    public List<AiUsageEvent> Events = [];
    public List<User> Users = [];
    public ICurrentUserService CurrentUser;
    public IDateTimeService Clock;
    public IAiFeatureCatalog Catalog;

    public AiReportTestContext(UserRole role = UserRole.Admin, GeminiOptions? gemini = null)
    {
        Users.Add(new User { Id = ActorId, FullName = "Admin", Email = "admin@x.test", Role = role, Status = UserStatus.Active });
        Context.SetupGet(c => c.AiUsageEvents).Returns(() => Events.BuildMockDbSet().Object);
        Context.SetupGet(c => c.Users).Returns(() => Users.BuildMockDbSet().Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns(ActorId.ToString());
        CurrentUser = current.Object;
        Clock = Mock.Of<IDateTimeService>(c => c.UtcNow == Now);
        Catalog = new AiFeatureCatalog(
            Options.Create(gemini ?? new GeminiOptions { ApiKey = "key" }),
            Options.Create(new AssistantOptions()),
            Options.Create(new PronunciationServiceOptions()));
    }

    public IApplicationDbContext Db => Context.Object;

    private long _nextId;

    public AiUsageEvent Add(
        AiFeature feature = AiFeature.PracticeConversation,
        AiUsageOutcome outcome = AiUsageOutcome.Succeeded,
        DateOnly? day = null,
        long? userId = 100,
        string? model = "m1",
        string? error = null,
        int latencyMs = 1000,
        short requests = 1,
        int? input = 10,
        int? output = 5,
        int? thinking = 1,
        bool fallback = false,
        DateTimeOffset? occurredAt = null)
    {
        var date = day ?? Today;
        var e = new AiUsageEvent
        {
            Id = ++_nextId,
            Feature = feature,
            Outcome = outcome,
            LocalDay = date,
            OccurredAt = occurredAt ?? new DateTimeOffset(date.ToDateTime(new TimeOnly(5, 0)), TimeSpan.Zero),
            UserId = userId,
            Model = model,
            ErrorCode = outcome == AiUsageOutcome.Failed ? error ?? "AI_FAILED" : null,
            LatencyMs = latencyMs,
            Requests = requests,
            InputTokens = input,
            OutputTokens = output,
            ThinkingTokens = thinking,
            UsedFallbackModel = fallback
        };
        Events.Add(e);
        return e;
    }

    public User AddUser(long id, string name, UserRole role = UserRole.Student)
    {
        var user = new User { Id = id, FullName = name, Email = $"u{id}@x.test", Role = role, Status = UserStatus.Active };
        Users.Add(user);
        return user;
    }
}
