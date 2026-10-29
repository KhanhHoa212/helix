using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class GetStudentAiContextQueryHandlerTests
{
    [Fact]
    public async Task Handle_WhenNoMemoryOrPlacement_ReturnsEmptyPersonalizationWithoutFabricatedDefaults()
    {
        // Arrange
        var handler = CreateHandler([], []);

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert
        Assert.Equal("A1", result.EffectiveCefrLevel);
        Assert.Equal("Beginner", result.EffectiveCourseLevel);
        Assert.Null(result.StrongestSkill);
        Assert.Null(result.WeakestSkill);
        Assert.Empty(result.ActiveWeaknesses);
        Assert.Empty(result.LearningGoals);
        Assert.Empty(result.DeviceAvailability);
        Assert.Null(result.LastMentorFeedback);
        Assert.Equal(0, result.StreakDays);
        Assert.Empty(result.WeeklyActiveDays!);
    }

    [Fact]
    public async Task Handle_WhenNewMemoryHasPlacementResult_SeedsLevelFromPlacement()
    {
        // Arrange
        var placement = new AssessmentResult
        {
            StudentId = 10,
            CefrLevel = CefrLevel.B1,
            SuggestedLevel = CourseLevel.Elementary,
            UsedForMatching = true,
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-2)
        };
        var handler = CreateHandler([], [placement]);

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert
        Assert.Equal("B1", result.EffectiveCefrLevel);
        Assert.Equal("Elementary", result.EffectiveCourseLevel);
        Assert.Null(result.WeakestSkill);
        Assert.Empty(result.ActiveWeaknesses);
    }

    [Fact]
    public async Task Handle_WhenMemoryHasPersonalization_ReturnsStoredValuesOnly()
    {
        // Arrange
        var memory = new StudentAiMemory
        {
            StudentId = 10,
            EffectiveCefrLevel = "B1",
            EffectiveCourseLevel = CourseLevel.Elementary,
            CoreProfileJson = """{"Goals":["Travel"],"Devices":["Phone"]}""",
            SkillMasteryJson = """{"StrongestSkill":{"Id":2,"Name":"Reading","Percent":82},"WeakestSkill":{"Id":4,"Name":"Grammar","Percent":41}}""",
            LearningMemoryJson = """{"ActiveWeaknesses":["Past tense"],"LastMentorFeedback":"Good effort"}""",
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-3),
            UpdatedAt = DateTimeOffset.UtcNow.AddDays(-1)
        };
        var handler = CreateHandler([memory], []);

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert
        Assert.Equal("B1", result.EffectiveCefrLevel);
        Assert.Equal("Elementary", result.EffectiveCourseLevel);
        Assert.Equal("Reading", result.StrongestSkill!.Name);
        Assert.Equal(82, result.StrongestSkill.Percent);
        Assert.Equal("Grammar", result.WeakestSkill!.Name);
        Assert.Equal(41, result.WeakestSkill.Percent);
        Assert.Equal(["Travel"], result.LearningGoals);
        Assert.Equal(["Phone"], result.DeviceAvailability);
        Assert.Equal(["Past tense"], result.ActiveWeaknesses);
        Assert.Equal("Good effort", result.LastMentorFeedback);
    }

    [Fact]
    public async Task Handle_WhenPlacementHasSkillScoresAndNoMemoryMastery_CalculatesStrongestAndWeakestSkill()
    {
        // Arrange: Placement with Reading (85%) and Listening (42%)
        var placement = new AssessmentResult
        {
            StudentId = 10,
            CefrLevel = CefrLevel.A2,
            SuggestedLevel = CourseLevel.Elementary,
            UsedForMatching = true,
            SkillScores = """{"1":{"percent":85.0},"2":{"percent":42.0}}""",
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-1)
        };

        var skillAreas = new List<SkillArea>
        {
            new() { Id = 1, Name = "Reading" },
            new() { Id = 2, Name = "Listening" }
        };

        var handler = CreateHandler([], [placement], skillAreas: skillAreas);

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert
        Assert.NotNull(result.StrongestSkill);
        Assert.Equal("Reading", result.StrongestSkill!.Name);
        Assert.Equal(85, result.StrongestSkill.Percent);

        Assert.NotNull(result.WeakestSkill);
        Assert.Equal("Listening", result.WeakestSkill!.Name);
        Assert.Equal(42, result.WeakestSkill.Percent);
    }

    [Fact]
    public async Task Handle_WhenStudentHasRecentSessions_ComputesAccurateStreakAndWeeklyActiveDays()
    {
        // Arrange: Student practiced today (2026-10-22) and yesterday (2026-10-21)
        var fixedDate = new DateTime(2026, 10, 22, 12, 0, 0, DateTimeKind.Utc); // Thursday
        var sessions = new List<AiPracticeSession>
        {
            new() { StudentId = 10, CreatedAt = new DateTimeOffset(fixedDate) },
            new() { StudentId = 10, CreatedAt = new DateTimeOffset(fixedDate.AddDays(-1)) }
        };

        var handler = CreateHandler([], [], sessions: sessions, fixedClock: fixedDate);

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert: 2 consecutive days = 2-day streak
        Assert.Equal(2, result.StreakDays);
        Assert.NotNull(result.WeeklyActiveDays);
        Assert.True(result.WeeklyActiveDays.Count >= 2);
    }

    private static GetStudentAiContextQueryHandler CreateHandler(
        List<StudentAiMemory> memories,
        List<AssessmentResult> placements,
        List<AiPracticeSession>? sessions = null,
        List<SkillArea>? skillAreas = null,
        DateTime? fixedClock = null)
    {
        var contextMock = new Mock<IApplicationDbContext>();

        var users = new List<User>
        {
            new()
            {
                Id = 10,
                FullName = "Student Ten",
                Email = "student10@helix.local",
                Role = UserRole.Student,
                Status = UserStatus.Active
            }
        };

        contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        contextMock.Setup(c => c.StudentAiMemories).Returns(memories.BuildMockDbSet().Object);
        contextMock.Setup(c => c.AssessmentResults).Returns(placements.BuildMockDbSet().Object);
        contextMock.Setup(c => c.AiPracticeSessions).Returns((sessions ?? []).BuildMockDbSet().Object);
        contextMock.Setup(c => c.SkillAreas).Returns((skillAreas ?? []).BuildMockDbSet().Object);
        contextMock
            .Setup(c => c.Submissions)
            .Returns(new List<Submission>().BuildMockDbSet().Object);
        contextMock
            .Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(fixedClock ?? new DateTime(2026, 10, 22, 0, 0, 0, DateTimeKind.Utc));

        return new GetStudentAiContextQueryHandler(
            contextMock.Object,
            currentUser.Object,
            clock.Object);
    }
}
