using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessionDetail;
using Helix.Domain.Entities;
using MediatR;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// A finished call's report is frozen: a pronunciation score that lands after the call ended (the 15 s wait ran out)
/// must not put a pronunciation block next to an overall score that was computed without it.
/// </summary>
[Collection(Helix.UnitTests.TestSupport.AiCallCompletionCollection.Name)]
public class ReportFrozenAtCompletionTests
{
    private const long SessionId = 7;

    /// <summary>A completed call whose report was saved with no pronunciation (nothing was scored then), and whose turn was scored afterwards.</summary>
    private static AiPracticeSession CompletedSession(bool scoresMeasured) => new()
    {
        Id = SessionId,
        StudentId = 10,
        Status = "Completed",
        ScenarioId = "s",
        ScenarioTitle = "Scenario",
        AiRole = "Barista",
        CefrLevel = "A2",
        TargetSkillName = "Speaking",
        CreatedAt = new DateTimeOffset(2026, 11, 14, 10, 0, 0, TimeSpan.Zero),
        Turns =
        [
            new AiPracticeTurn
            {
                Id = 1, Role = "user", Content = "Cats books likes bus yes", CreatedAt = DateTimeOffset.UnixEpoch,
                FeedbackJson = JsonSerializer.Serialize(PronunciationSessionStatsTests.ScoredTurn(70, 80, PronunciationSessionStatsTests.WeakFinalS()))
            }
        ],
        SummaryFeedbackJson = JsonSerializer.Serialize(new GeminiSessionSummaryResult(80, null, 100, "Nice", [], ScoresMeasured: scoresMeasured))
    };

    private static Mock<IApplicationDbContext> Db(AiPracticeSession session)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>().BuildMockDbSet().Object);
        return context;
    }

    private static ICurrentUserService User()
    {
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        return user.Object;
    }

    private static async Task<AiSessionSummaryDto> Reopen(AiPracticeSession session)
    {
        var ai = new Mock<IAiPersonalizationService>(MockBehavior.Strict);
        var handler = new CompleteAiPracticeSessionCommandHandler(
            Db(session).Object, User(), new Mock<IDateTimeService>().Object, ai.Object, new Mock<ISender>().Object, new Mock<IPronunciationScoringQueue>().Object);
        return await handler.Handle(new CompleteAiPracticeSessionCommand(SessionId), CancellationToken.None);
    }

    private static async Task<AiSessionSummaryDto> Detail(AiPracticeSession session)
    {
        var handler = new GetStudentAiPracticeSessionDetailQueryHandler(Db(session).Object, User(), new Mock<IFileStorageService>().Object, Mock.Of<IDateTimeService>());
        return (await handler.Handle(new GetStudentAiPracticeSessionDetailQuery(SessionId), CancellationToken.None)).Summary!;
    }

    [Fact]
    public async Task EndingAFinishedCallAgain_KeepsItsReportWithoutLateScores()
    {
        var summary = await Reopen(CompletedSession(scoresMeasured: true));

        Assert.Null(summary.Pronunciation);
        Assert.Equal(80, summary.OverallScore);
    }

    [Fact]
    public async Task OpeningAFinishedCallLater_ShowsItsReportWithoutLateScores()
    {
        Assert.Null((await Detail(CompletedSession(scoresMeasured: true))).Pronunciation);
    }

    [Fact]
    public async Task ReportSavedBeforeScoresWereMeasured_StillShowsTheStatsOfItsTurns()
    {
        Assert.Equal(70, (await Reopen(CompletedSession(scoresMeasured: false))).Pronunciation!.AverageScore);
        Assert.Equal(70, (await Detail(CompletedSession(scoresMeasured: false))).Pronunciation!.AverageScore);
    }
}
