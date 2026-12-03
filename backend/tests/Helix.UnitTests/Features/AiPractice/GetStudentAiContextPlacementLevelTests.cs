using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>The AI context carries the placement level by the shared rule, and the prompt tells the AI when the newest result is not confirmed.</summary>
public class GetStudentAiContextPlacementLevelTests
{
    private const long StudentId = 10;

    private static (List<AssessmentAttempt> Attempts, List<ResultEstimate> Estimates, GetStudentAiContextQueryHandler Handler) Create()
    {
        var attempts = new List<AssessmentAttempt>();
        var estimates = new List<ResultEstimate>();
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User>
            { new() { Id = StudentId, FullName = "Student", Email = "s@example.invalid", Role = UserRole.Student, Status = UserStatus.Active } }).Object);
        context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(new List<StudentAiMemory>()).Object);
        context.SetupGet(c => c.AiPracticeSessions).Returns(MockDbSetFactory.Create(new List<AiPracticeSession>()).Object);
        context.SetupGet(c => c.Grades).Returns(MockDbSetFactory.Create(new List<Grade>()).Object);
        // The profile and the skill areas are read with the account in one statement.
        context.SetupGet(c => c.LearningProfiles).Returns(MockDbSetFactory.Create(new List<LearningProfile>()).Object);
        context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
        context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(attempts).Object);
        context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(estimates).Object);
        context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns(StudentId.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 18, 0, 0, 0, DateTimeKind.Utc));
        return (attempts, estimates, new GetStudentAiContextQueryHandler(context.Object, user.Object, clock.Object));
    }

    private static void Result(List<AssessmentAttempt> attempts, List<ResultEstimate> estimates, int daysAgo, string? level, string method = AdaptivePlacementPolicy.AlgorithmV3)
    {
        var id = attempts.Count + 1;
        attempts.Add(new AssessmentAttempt { Id = id, StudentId = StudentId, AssessmentId = 1, Status = AttemptStatus.Graded });
        var evidence = AdaptivePlacementPolicy.Write(new AdaptivePlacementResult(id, StudentId, DateTimeOffset.UtcNow, "Completed", "StableEvidence",
            level is null ? "InsufficientEvidence" : "Provisional", level, 3, 10, method, []));
        estimates.Add(new ResultEstimate { Id = id, AttemptId = id, IsCurrent = true, MethodVersion = method, EstimatedCefr = level,
            EstimationStatus = level is null ? "InsufficientEvidence" : "Provisional", EvidenceSummaryJson = evidence, CreatedAt = DateTimeOffset.UtcNow.AddDays(-daysAgo) });
    }

    [Fact]
    public async Task Handle_WithNoPlacementResult_HasNoPlacementLevel()
    {
        var (_, _, handler) = Create();

        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Null(result.PlacementLevel);
        Assert.False(result.PlacementLevelHolding);
    }

    [Fact]
    public async Task Handle_ALowerNewestResult_KeepsTheConfirmedLevelAndSaysItIsHeld()
    {
        var (attempts, estimates, handler) = Create();
        Result(attempts, estimates, daysAgo: 40, level: "B2");
        Result(attempts, estimates, daysAgo: 1, level: "A2");

        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal("B2", result.PlacementLevel);
        Assert.True(result.PlacementLevelHolding);
    }

    [Fact]
    public async Task Handle_ASecondLowerResult_BringsTheLevelDown()
    {
        var (attempts, estimates, handler) = Create();
        Result(attempts, estimates, daysAgo: 60, level: "B2");
        Result(attempts, estimates, daysAgo: 30, level: "A2");
        Result(attempts, estimates, daysAgo: 1, level: "B1");

        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal("B1", result.PlacementLevel);
        Assert.False(result.PlacementLevelHolding);
    }

    private static StudentAiContextSummaryDto Summary(string? level, bool holding, bool withEvidence = true) => new(
        "B1", "Elementary", [], [], null, null, [], null,
        PlacementEvidence: withEvidence
            ? new AdaptivePlacementResult(1, StudentId, DateTimeOffset.UtcNow, "Completed", "StableEvidence", "Provisional", "A2", 3, 10,
                AdaptivePlacementPolicy.AlgorithmV3, [new(1, "Grammar", 8, 6, 8, "A2", [])])
            : null,
        PlacementLevel: level, PlacementLevelHolding: holding);

    [Fact]
    public void ThePromptContext_NamesTheConfirmedLevel_AndWarnsWhenTheNewestResultIsNotConfirmed()
    {
        var text = PracticePrompts.AdaptivePlacementPracticeContext(Summary("B2", holding: true));

        Assert.Contains("\"currentLevel\":\"B2\"", text);
        Assert.Contains("\"newestResultNotYetConfirmed\":true", text);
    }

    [Fact]
    public void ThePromptContext_ForAConfirmedLevel_DoesNotWarn()
    {
        var text = PracticePrompts.AdaptivePlacementPracticeContext(Summary("A2", holding: false));

        Assert.Contains("\"currentLevel\":\"A2\"", text);
        Assert.Contains("\"newestResultNotYetConfirmed\":false", text);
    }

    [Fact]
    public void ThePromptContext_WithNoEvidence_StaysTheSentenceItAlwaysWas() =>
        Assert.Equal("No structured adaptive-placement evidence is available.",
            PracticePrompts.AdaptivePlacementPracticeContext(Summary(null, holding: false, withEvidence: false)));
}
