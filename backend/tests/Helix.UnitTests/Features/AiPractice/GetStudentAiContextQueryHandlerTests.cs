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
        var memories = new List<StudentAiMemory>();
        var (handler, context) = Create(memories);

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
        // Reading the context never writes: no memory row is created and nothing is saved.
        Assert.Empty(memories);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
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
            LearningMemoryJson = """{"ActiveWeaknesses":["Past tense"],"LastMentorFeedback":"{\"answers\":[1,2]}"}""",
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-3),
            UpdatedAt = DateTimeOffset.UtcNow.AddDays(-1)
        };
        var handler = Create([memory]).Handler;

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
        // An old copy frozen in memory (it held the student's answers) is ignored.
        Assert.Null(result.LastMentorFeedback);
    }

    [Fact]
    public async Task Handle_WhenAGradeWasReturned_UsesTheMentorFeedbackOfTheLatestCurrentGrade()
    {
        // Arrange
        Grade Grade(long id, string feedback, long studentId, SubmissionStatus status, bool current, int daysAgo) => new()
        {
            Id = id,
            Feedback = feedback,
            IsCurrent = current,
            GradedAt = new DateTimeOffset(2026, 10, 22, 0, 0, 0, TimeSpan.Zero).AddDays(-daysAgo),
            Submission = new Submission { StudentId = studentId, Status = status }
        };
        var grades = new List<Grade>
        {
            Grade(1, "Older returned feedback", 10, SubmissionStatus.Returned, current: true, daysAgo: 5),
            Grade(2, "Newest returned feedback", 10, SubmissionStatus.Returned, current: true, daysAgo: 1),
            Grade(3, "Replaced grade", 10, SubmissionStatus.Returned, current: false, daysAgo: 0),
            Grade(4, "Another student's feedback", 11, SubmissionStatus.Returned, current: true, daysAgo: 0),
            Grade(5, "Not returned yet", 10, SubmissionStatus.Graded, current: true, daysAgo: 0)
        };
        var handler = Create([], grades: grades).Handler;

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert
        Assert.Equal("Newest returned feedback", result.LastMentorFeedback);
    }

    [Fact]
    public async Task Handle_WhenASessionHappenedAfterMidnightInVietnam_CountsItForThatVietnameseDay()
    {
        // Arrange: 17:30 UTC on 21 Oct is 00:30 on Thursday 22 Oct in Vietnam; "now" is 10:00 on 22 Oct there.
        var now = new DateTime(2026, 10, 22, 3, 0, 0, DateTimeKind.Utc);
        var sessions = new List<AiPracticeSession>
        {
            new() { StudentId = 10, CreatedAt = new DateTimeOffset(2026, 10, 21, 17, 30, 0, TimeSpan.Zero) }
        };
        var handler = Create([], sessions: sessions, fixedClock: now).Handler;

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert: Thursday (Monday = 0) is active, not Wednesday.
        Assert.Equal(1, result.StreakDays);
        Assert.Equal([3], result.WeeklyActiveDays);
    }

    [Fact]
    public async Task Handle_WhenAFixedPaperPlacementResultStillExists_DoesNotSeedLevelOrSkillMastery()
    {
        // Arrange: a result kept from the retired fixed-paper test must not feed the AI memory any more.
        var legacyResult = new AssessmentResult
        {
            StudentId = 10,
            CefrLevel = CefrLevel.B1,
            SuggestedLevel = CourseLevel.Elementary,
            UsedForMatching = true,
            SkillScores = """{"1":{"percent":85.0},"2":{"percent":42.0}}""",
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-1)
        };
        var skillAreas = new List<SkillArea> { new() { Id = 1, Name = "Reading" }, new() { Id = 2, Name = "Listening" } };
        var (handler, context) = Create([], skillAreas: skillAreas, legacyResults: [legacyResult]);

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert
        Assert.Equal("A1", result.EffectiveCefrLevel);
        Assert.Equal("Beginner", result.EffectiveCourseLevel);
        Assert.Null(result.StrongestSkill);
        Assert.Null(result.WeakestSkill);
        context.VerifyGet(c => c.AssessmentResults, Times.Never);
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

        var handler = Create([], sessions: sessions, fixedClock: fixedDate).Handler;

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert: 2 consecutive days = 2-day streak
        Assert.Equal(2, result.StreakDays);
        Assert.NotNull(result.WeeklyActiveDays);
        Assert.True(result.WeeklyActiveDays.Count >= 2);
    }

    private static (GetStudentAiContextQueryHandler Handler, Mock<IApplicationDbContext> Context) Create(
        List<StudentAiMemory> memories,
        List<AiPracticeSession>? sessions = null,
        List<SkillArea>? skillAreas = null,
        List<AssessmentResult>? legacyResults = null,
        DateTime? fixedClock = null,
        List<Grade>? grades = null)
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
        contextMock.Setup(c => c.AssessmentResults).Returns((legacyResults ?? []).BuildMockDbSet().Object);
        contextMock.Setup(c => c.AiPracticeSessions).Returns((sessions ?? []).BuildMockDbSet().Object);
        contextMock.Setup(c => c.SkillAreas).Returns((skillAreas ?? []).BuildMockDbSet().Object);
        contextMock
            .Setup(c => c.Submissions)
            .Returns(new List<Submission>().BuildMockDbSet().Object);
        contextMock.Setup(c => c.Grades).Returns((grades ?? []).BuildMockDbSet().Object);
        contextMock
            .Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(fixedClock ?? new DateTime(2026, 10, 22, 0, 0, 0, DateTimeKind.Utc));

        return (new GetStudentAiContextQueryHandler(
            contextMock.Object,
            currentUser.Object,
            clock.Object), contextMock);
    }
}
