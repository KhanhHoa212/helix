using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessionDetail;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// The report of an old call shows every mistake of that call, read from its stored report, with ids that lead "Fix it" back to the
/// memory mistake of each topic (see <c>SessionMistakes</c>).
/// </summary>
public class SessionDetailMistakesTests
{
    private const long SessionId = 5;

    private static AiPracticeSession Session() => new()
    {
        Id = SessionId,
        StudentId = 10,
        Status = "Completed",
        ScenarioId = "cafe-order",
        ScenarioTitle = "Cafe",
        AiRole = "Barista",
        CefrLevel = "A2",
        TargetSkillName = "Speaking",
        CreatedAt = new DateTimeOffset(2026, 11, 14, 10, 0, 0, TimeSpan.Zero),
        CompletedAt = new DateTimeOffset(2026, 11, 14, 10, 5, 0, TimeSpan.Zero),
        Turns = [],
        SummaryFeedbackJson = JsonSerializer.Serialize(new GeminiSessionSummaryResult(
            80, 80, 80, "Nice",
            [new GeminiExtractedMistake("Grammar", "I go", "I went", "Past simple", "past_simple")]))
    };

    private static StudentAiMemory Memory(params AiRecordedMistakeItem[] mistakes) => new()
    {
        StudentId = 10,
        LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload { RecordedMistakes = [.. mistakes] })
    };

    private static async Task<StudentAiPracticeSessionDetailDto> Run(AiPracticeSession session, StudentAiMemory? memory)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.StudentAiMemories)
            .Returns((memory is null ? new List<StudentAiMemory>() : [memory]).BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");

        var handler = new GetStudentAiPracticeSessionDetailQueryHandler(context.Object, user.Object, new Mock<IFileStorageService>().Object, Mock.Of<IDateTimeService>());
        return await handler.Handle(new GetStudentAiPracticeSessionDetailQuery(SessionId), CancellationToken.None);
    }

    [Fact]
    public async Task ReportMistakes_PointToTheMemoryMistakeOfTheirTopic_AndShowItsState()
    {
        var saved = new AiRecordedMistakeItem
        {
            Id = "keep-me", SessionId = SessionId, GrammarRuleTag = "past_simple",
            OriginalExcerpt = "I go", CorrectedExcerpt = "I went", MasteryStatus = "Reviewing"
        };
        var mastered = new AiRecordedMistakeItem { Id = "done", SessionId = 99, MasteryStatus = "Mastered" };
        var otherOpen = new AiRecordedMistakeItem { Id = "other", SessionId = 99, MasteryStatus = "New" };

        var detail = await Run(Session(), Memory(saved, mastered, otherOpen));

        var summary = detail.Summary!;
        Assert.Equal(["keep-me~5~0"], summary.NewMistakes.Select(m => m.Id));
        Assert.Equal("Reviewing", summary.NewMistakes[0].MasteryStatus);
        Assert.Equal(["keep-me", "other"], summary.AllUnmasteredMistakes.Select(m => m.Id));
    }

    // The memory keeps one mistake per topic: a later call of the same topic files it under that call. The old report still shows its own.
    [Fact]
    public async Task ReportOfAnOldCall_KeepsItsMistakes_AfterALaterCallFiledTheTopicAgain()
    {
        var refiled = new AiRecordedMistakeItem
        {
            Id = "past", SessionId = 99, GrammarRuleTag = "past_simple", OriginalExcerpt = "I eat", CorrectedExcerpt = "I ate",
            MasteryStatus = "New"
        };

        var detail = await Run(Session(), Memory(refiled));

        var mistake = Assert.Single(detail.Summary!.NewMistakes);
        Assert.Equal(("past~5~0", "I went"), (mistake.Id, mistake.CorrectedExcerpt));
    }

    [Fact]
    public async Task MistakeNoLongerInMemory_IsRebuiltFromTheStoredSummary()
    {
        var detail = await Run(Session(), memory: null);

        var mistake = Assert.Single(detail.Summary!.NewMistakes);
        Assert.Equal("I went", mistake.CorrectedExcerpt);
        Assert.Equal("New", mistake.MasteryStatus);
    }
}
