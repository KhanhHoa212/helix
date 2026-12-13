using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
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
    public async Task Handle_WhenMemoryHasPersonalization_ReturnsStoredValuesAndTheOpenMistakes()
    {
        // Arrange
        var memory = new StudentAiMemory
        {
            StudentId = 10,
            EffectiveCefrLevel = "B1",
            EffectiveCourseLevel = CourseLevel.Elementary,
            CoreProfileJson = """{"Goals":["Travel"],"Devices":["Phone"]}""",
            SkillMasteryJson = """{"StrongestSkill":{"Id":2,"Name":"Reading","Percent":82},"WeakestSkill":{"Id":4,"Name":"Grammar","Percent":41}}""",
            // A free-text list stored before topics is left over in old rows: the lines now come from the open mistakes.
            LearningMemoryJson = """
                {"ActiveWeaknesses":["Past tense"],"LastMentorFeedback":"{\"answers\":[1,2]}","RecordedMistakes":[
                  {"Id":"m1","GrammarRuleTag":"past-simple","Explanation":"Dùng quá khứ đơn","MasteryStatus":"Reviewing","OccurrenceCount":2,
                   "LastSeenAt":"2026-11-10T09:00:00+00:00"},
                  {"Id":"m2","GrammarRuleTag":"articles","Explanation":"a/an","MasteryStatus":"Mastered","OccurrenceCount":5,
                   "LastSeenAt":"2026-11-10T09:00:00+00:00"}]}
                """,
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-3),
            UpdatedAt = DateTimeOffset.UtcNow.AddDays(-1)
        };
        var handler = Create([memory]).Handler;

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert
        Assert.Equal("Reading", result.StrongestSkill!.Name);
        Assert.Equal(82, result.StrongestSkill.Percent);
        Assert.Equal("Grammar", result.WeakestSkill!.Name);
        Assert.Equal(41, result.WeakestSkill.Percent);
        // The memory's core profile is no longer read: goals come from the learning profile, and nothing records devices.
        Assert.Empty(result.LearningGoals);
        Assert.Empty(result.DeviceAvailability);
        Assert.Equal(["past-simple: Dùng quá khứ đơn"], result.ActiveWeaknesses);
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
            new()
            {
                StudentId = 10, Status = "Completed", CreatedAt = new DateTimeOffset(2026, 10, 21, 17, 20, 0, TimeSpan.Zero),
                CompletedAt = new DateTimeOffset(2026, 10, 21, 17, 30, 0, TimeSpan.Zero),
            },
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
            new() { StudentId = 10, Status = "Completed", CreatedAt = new DateTimeOffset(fixedDate), CompletedAt = new DateTimeOffset(fixedDate) },
            new()
            {
                StudentId = 10, Status = "Completed", CreatedAt = new DateTimeOffset(fixedDate.AddDays(-1)),
                CompletedAt = new DateTimeOffset(fixedDate.AddDays(-1)),
            },
        };

        var handler = Create([], sessions: sessions, fixedClock: fixedDate).Handler;

        // Act
        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert: 2 consecutive days = 2-day streak
        Assert.Equal(2, result.StreakDays);
        Assert.NotNull(result.WeeklyActiveDays);
        Assert.True(result.WeeklyActiveDays.Count >= 2);
    }

    [Fact]
    public async Task Handle_WhenTheLearningProfileHasGoalsAndSkills_ReturnsThemInsteadOfTheEmptyMemoryProfile()
    {
        // Arrange: the memory's core profile is never written in practice; the learning profile is what the student filled in.
        var memory = new StudentAiMemory { StudentId = 10, CoreProfileJson = """{"Goals":["Old goal"]}""" };
        var profiles = new List<LearningProfile>
        {
            new() { StudentId = 10, LearningGoals = " Communicate confidently \n\nPass school exams\ncommunicate confidently", TargetSkills = "[3,1,99]" },
            new() { StudentId = 11, LearningGoals = "Another student's goal", TargetSkills = "[2]" }
        };
        var areas = new List<SkillArea>
        {
            new() { Id = 1, Name = "Reading" }, new() { Id = 2, Name = "Listening" }, new() { Id = 3, Name = "Grammar & Vocabulary" }
        };

        // Act
        var result = await Create([memory], skillAreas: areas, profiles: profiles).Handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        // Assert: one goal per line, trimmed, without repeats; the combined area counts for both skills; an unknown id adds nothing.
        Assert.Equal(["Communicate confidently", "Pass school exams"], result.LearningGoals);
        Assert.Equal(["Grammar", "Vocabulary", "Reading"], result.TargetSkills);
    }

    [Fact]
    public async Task Handle_WhenTheLearningProfileIsEmpty_HasNoGoalsAndNoTargetSkills_EvenWithAnOldMemoryProfile()
    {
        var memory = new StudentAiMemory { StudentId = 10, CoreProfileJson = """{"Goals":["Travel"]}""" };
        var profiles = new List<LearningProfile> { new() { StudentId = 10, LearningGoals = "  ", TargetSkills = "[]" } };

        var result = await Create([memory], profiles: profiles).Handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Empty(result.LearningGoals);
        Assert.Empty(result.TargetSkills!);
    }

    // ---- the level of each skill, read from the state the ledger built (learning companion, step 3)

    private static StudentAiMemory MemoryWithSkillState(params LearningEvidence[] rows)
    {
        var now = new DateTimeOffset(2026, 10, 22, 0, 0, 0, TimeSpan.Zero);
        var state = SkillMasteryProjector.Project(rows, now);
        var json = JsonSerializer.Serialize(LearningStateWriter.Document.From(state, rows.Length, now, new Dictionary<string, long>()), LearningStateWriter.Json);
        return new StudentAiMemory { StudentId = 10, SkillMasteryJson = json, CreatedAt = now, UpdatedAt = now };
    }

    private static LearningEvidence LedgerRow(string skill, EvidenceFinality finality, decimal? score, decimal weight, string? band, int daysAgo, string reference) =>
        new(EvidenceSources.Placement, reference, skill, null, score, finality, weight, band, new DateTimeOffset(2026, 10, 22, 0, 0, 0, TimeSpan.Zero).AddDays(-daysAgo));

    [Fact]
    public async Task Handle_WhenTheLedgerBuiltASkillState_ReturnsTheLevelOfEachSkill()
    {
        // The test context has no ledger at all: reaching for it would fail, which is how this proves the levels come from the memory row alone.
        var memory = MemoryWithSkillState(
            LedgerRow("Grammar", EvidenceFinality.Final, 0.8m, 1.0m, "B1", 2, "1"),
            LedgerRow("Vocabulary", EvidenceFinality.Provisional, 0.4m, 0.5m, null, 2, "1"));
        var handler = Create([memory]).Handler;

        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        var levels = result.SkillLevels!.ToDictionary(l => l.Skill);
        Assert.Equal(7, levels.Count);
        Assert.Equal(("B1", EvidenceSources.Placement, "Developing"), (levels["Grammar"].Level, levels["Grammar"].Source, levels["Grammar"].Status));
        Assert.Null(levels["Grammar"].HeldLevel);
        Assert.NotNull(levels["Grammar"].MeasuredAt);
        // An estimate with a score is not a level.
        Assert.Equal(("Emerging", (string?)null), (levels["Vocabulary"].Status, levels["Vocabulary"].Level));
        Assert.Equal(0.4m, levels["Vocabulary"].Score);
        // Nothing measured Speaking, so it stays unknown. Nothing is inferred from the other skills.
        Assert.Equal(("NoData", (string?)null, (decimal?)null), (levels["Speaking"].Status, levels["Speaking"].Level, levels["Speaking"].Score));
        Assert.Null(levels["Pronunciation"].Level);
    }

    [Fact]
    public async Task Handle_WhenTheNewestLevelIsLower_ReturnsTheConfirmedLevelAndTheHeldOne()
    {
        var memory = MemoryWithSkillState(
            LedgerRow("Grammar", EvidenceFinality.Final, 0.9m, 1.0m, "B2", 6, "1"),
            LedgerRow("Grammar", EvidenceFinality.Final, 0.6m, 1.0m, "B1", 1, "2"));

        var result = await Create([memory]).Handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        var grammar = result.SkillLevels!.Single(l => l.Skill == "Grammar");
        Assert.Equal(("B2", "B1"), (grammar.Level, grammar.HeldLevel));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("{}")]
    [InlineData("{not json")]
    [InlineData("{\"StrongestSkill\":{\"Id\":2,\"Name\":\"Reading\",\"Percent\":82}}")]
    public async Task Handle_WhenThereIsNoSkillStateYet_LeavesSkillLevelsNullAndTheRestAsItWas(string? skillMasteryJson)
    {
        var memories = skillMasteryJson is null ? new List<StudentAiMemory>() : [new StudentAiMemory { StudentId = 10, SkillMasteryJson = skillMasteryJson }];

        var result = await Create(memories).Handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Null(result.SkillLevels);
    }

    // Thursday 22 Oct 2026, 10:00 in Vietnam.
    private static readonly DateTime StudyNow = new(2026, 10, 22, 3, 0, 0, DateTimeKind.Utc);

    private static StudentLearningEvidence Practised(string source, int daysAgo, long student = 10) => new()
    {
        StudentId = student, Source = source, SourceRef = $"{source}:{daysAgo}", Skill = CompanionSkills.Grammar, Finality = "Engagement",
        Weight = 0m, OccurredAt = new DateTimeOffset(StudyNow).AddDays(-daysAgo), IdempotencyKey = $"{source}:{daysAgo}:{student}",
    };

    // A mistake review and a "Fix it" drill are only remembered by the ledger, and they are practice like any other. A placement is a test, not
    // practice, and another student's practice is not this student's.
    // Opening a call and hanging up without a word is not studying: only a finished call makes a study day.
    [Fact]
    public async Task Handle_ACallOpenedButNeverFinished_MakesNoStudyDay()
    {
        var fixedDate = new DateTime(2026, 10, 22, 12, 0, 0, DateTimeKind.Utc);
        var sessions = new List<AiPracticeSession>
        {
            new() { StudentId = 10, Status = "Abandoned", CreatedAt = new DateTimeOffset(fixedDate) },
            new() { StudentId = 10, Status = "Active", CreatedAt = new DateTimeOffset(fixedDate.AddDays(-1)) },
        };

        var result = await Create([], sessions: sessions, fixedClock: fixedDate).Handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal(0, result.StreakDays);
        Assert.Empty(result.WeeklyActiveDays);
    }

    [Fact]
    public async Task Handle_AMistakeReviewOrAFixItDrill_MakesAStudyDay()
    {
        var ledger = new List<StudentLearningEvidence>
        {
            Practised(EvidenceSources.FixIt, 0),
            Practised(EvidenceSources.Workout, 1),
            Practised(EvidenceSources.Placement, 2),
            Practised(EvidenceSources.Workout, 2, student: 99),
        };
        var handler = Create([], fixedClock: StudyNow, ledger: ledger).Handler;

        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal(2, result.StreakDays);
        Assert.Equal([2, 3], result.WeeklyActiveDays);
    }

    // A vocabulary lesson counts once its quiz is finished, or once its flashcards were really studied (a minute of active time): a lesson only
    // opened, or a quiz left half done, is not a study day.
    [Fact]
    public async Task Handle_AVocabularyLesson_MakesAStudyDayOnlyWhenItWasStudied()
    {
        var now = new DateTimeOffset(StudyNow);
        var quizzes = new List<VocabTestAttempt>
        {
            new() { StudentId = 10, Finished = true, StartedAt = now.AddMinutes(-5), FinishedAt = now },
            new() { StudentId = 10, Finished = false, StartedAt = now.AddDays(-3) },
        };
        var cards = new List<VocabStudySession>
        {
            new() { StudentId = 10, ActiveSeconds = 120, StartedAt = now.AddDays(-1), LastActivityAt = now.AddDays(-1) },
            new() { StudentId = 10, ActiveSeconds = 30, StartedAt = now.AddDays(-2), LastActivityAt = now.AddDays(-2) },
            new() { StudentId = 99, ActiveSeconds = 600, StartedAt = now.AddDays(-2), LastActivityAt = now.AddDays(-2) },
        };
        var handler = Create([], fixedClock: StudyNow, vocabQuizzes: quizzes, vocabCards: cards).Handler;

        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal(2, result.StreakDays);
        Assert.Equal([2, 3], result.WeeklyActiveDays);
    }

    // Class homework handed in is study too (slice 4.3), on the day it was handed in, whatever its kind; a submission withdrawn again is not,
    // and another student's homework is not this student's.
    [Fact]
    public async Task Handle_ClassHomeworkHandedIn_MakesAStudyDay()
    {
        var now = new DateTimeOffset(StudyNow);
        var homework = new List<Submission>
        {
            new() { StudentId = 10, Status = SubmissionStatus.Submitted, SubmittedAt = now.AddHours(-1) },
            new() { StudentId = 10, Status = SubmissionStatus.Returned, SubmittedAt = now.AddDays(-1) },
            new() { StudentId = 10, Status = SubmissionStatus.NotSubmitted, SubmittedAt = now.AddDays(-2) },
            new() { StudentId = 99, Status = SubmissionStatus.Submitted, SubmittedAt = now.AddDays(-2) },
        };
        var handler = Create([], fixedClock: StudyNow, homework: homework).Handler;

        var result = await handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal(2, result.StreakDays);
        Assert.Equal([2, 3], result.WeeklyActiveDays);
    }

    // The first read covers a month; a streak that reaches its start goes on reading further back, so a long streak is never cut at about 32 days.
    [Theory]
    [InlineData(40, 40)]
    [InlineData(700, 700)]
    [InlineData(1200, StudyStreakReader.LongestWindowDays + 1)]
    public async Task Handle_AStreakLongerThanTheFirstWindow_IsCountedInFull(int studiedDays, int expected)
    {
        var now = new DateTimeOffset(StudyNow);
        var homework = Enumerable.Range(0, studiedDays)
            .Select(d => new Submission { StudentId = 10, Status = SubmissionStatus.Submitted, SubmittedAt = now.AddDays(-d) })
            .Append(new Submission { StudentId = 10, Status = SubmissionStatus.Submitted, SubmittedAt = now.AddDays(-studiedDays - 5) })
            .ToList();

        var result = await Create([], fixedClock: StudyNow, homework: homework).Handler.Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal(expected, result.StreakDays);
    }

    // MockQueryable runs LINQ in memory; rendering the query with the real provider proves PostgreSQL gets one statement for every kind of practice.
    [Fact]
    public void StudyMoments_TranslatesToOneStatementOverEveryKindOfPractice()
    {
        using var context = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused").Options);

        var sql = GetStudentAiContextQueryHandler.StudyMoments(context, 10, new DateTimeOffset(StudyNow).AddDays(-31), selfStudy: true, ledger: true,
            listeningDictation: true)!
            .ToQueryString();

        foreach (var table in new[] { "self_study_sessions", "student_learning_evidence", "vocab_test_attempts", "vocab_study_sessions", "submissions",
                     "listening_dictation_attempts" })
            Assert.Contains(table, sql);
        Assert.Contains("UNION ALL", sql);
    }

    private static (GetStudentAiContextQueryHandler Handler, Mock<IApplicationDbContext> Context) Create(
        List<StudentAiMemory> memories,
        List<AiPracticeSession>? sessions = null,
        List<SkillArea>? skillAreas = null,
        List<AssessmentResult>? legacyResults = null,
        DateTime? fixedClock = null,
        List<Grade>? grades = null,
        List<LearningProfile>? profiles = null,
        List<StudentLearningEvidence>? ledger = null,
        List<VocabTestAttempt>? vocabQuizzes = null,
        List<VocabStudySession>? vocabCards = null,
        List<Submission>? homework = null)
    {
        var contextMock = new Mock<IApplicationDbContext>();
        if (ledger is not null)
        {
            contextMock.Setup(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(ledger).Object);
            contextMock.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        }
        if (vocabQuizzes is not null) contextMock.Setup(c => c.VocabTestAttempts).Returns(vocabQuizzes.BuildMockDbSet().Object);
        if (vocabCards is not null) contextMock.Setup(c => c.VocabStudySessions).Returns(vocabCards.BuildMockDbSet().Object);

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
            .Returns((homework ?? []).BuildMockDbSet().Object);
        contextMock.Setup(c => c.Grades).Returns((grades ?? []).BuildMockDbSet().Object);
        contextMock.Setup(c => c.LearningProfiles).Returns((profiles ?? []).BuildMockDbSet().Object);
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
