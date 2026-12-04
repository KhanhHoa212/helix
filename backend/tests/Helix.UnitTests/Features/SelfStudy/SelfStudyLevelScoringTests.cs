using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>
/// Only questions at a session's own level move the practice level. A session whose level ran out is filled with easier
/// questions, and answering those well must not lift the student to the next level.
/// </summary>
public class SelfStudyLevelScoringTests
{
    private static readonly DateTimeOffset Now = SelfStudyFixture.Now;

    private static void AddSession(SelfStudyFixture f, long id, string level, string questionLevel, int correct, int total, int daysAgo)
    {
        var session = new SelfStudySession
        {
            Id = id, StudentId = SelfStudyFixture.StudentId, Skill = "Vocabulary", PracticeLevel = level,
            Status = SelfStudyStatuses.Completed, ReasonCode = SelfStudyReasons.StudentChoice, QuestionCount = total,
            CreatedAt = Now.AddDays(-daysAgo), EndedAt = Now.AddDays(-daysAgo),
        };
        for (var i = 0; i < total; i++)
        {
            var versionId = id * 100 + i;
            f.Versions.Add(new QuestionContentVersion { Id = versionId, TargetCefr = questionLevel });
            session.Items.Add(new SelfStudyItem
            {
                Id = versionId, Session = session, SessionId = id, Position = i + 1, QuestionVersionId = versionId, FamilyId = versionId,
                Source = SelfStudySources.Approved, IsCorrect = i < correct, AnsweredAt = Now.AddDays(-daysAgo),
            });
        }
        f.Sessions.Add(session);
        f.Items.AddRange(session.Items);
    }

    // With no measured level practice starts at A1 and may move one level either way.

    [Fact]
    public async Task PracticeLevel_SessionsFilledWithEasierQuestions_DoNotMoveTheLevelUp()
    {
        var f = new SelfStudyFixture();
        // Two "A1" sessions made only of easier PreA1 questions, all answered right.
        AddSession(f, 1, "A1", "PreA1", correct: 13, total: 13, daysAgo: 2);
        AddSession(f, 2, "A1", "PreA1", correct: 8, total: 8, daysAgo: 1);

        Assert.Equal("A1", await LevelAsync(f));
    }

    [Fact]
    public async Task PracticeLevel_TwoGoodSessionsAtTheLevel_StillMoveTheLevelUp()
    {
        var f = new SelfStudyFixture();
        AddSession(f, 1, "A1", "A1", correct: 12, total: 15, daysAgo: 2);
        AddSession(f, 2, "A1", "A1", correct: 14, total: 15, daysAgo: 1);

        Assert.Equal("A2", await LevelAsync(f));
    }

    [Fact]
    public async Task PracticeLevel_AMixedSession_CountsOnlyItsQuestionsAtTheLevel()
    {
        var f = new SelfStudyFixture();
        AddSession(f, 1, "A1", "A1", correct: 4, total: 5, daysAgo: 2);
        // 10 easy PreA1 answers all right and 4 A1 answers with 2 right: the A1 share is 50 %, not 86 %.
        AddSession(f, 2, "A1", "PreA1", correct: 10, total: 10, daysAgo: 1);
        var session = f.Sessions.Single(s => s.Id == 2);
        for (var i = 0; i < 4; i++)
        {
            f.Versions.Add(new QuestionContentVersion { Id = 9000 + i, TargetCefr = "A1" });
            var item = new SelfStudyItem
            {
                Id = 9000 + i, Session = session, SessionId = 2, QuestionVersionId = 9000 + i, FamilyId = 9000 + i, Position = 11 + i,
                Source = SelfStudySources.Approved, IsCorrect = i < 2, AnsweredAt = Now.AddDays(-1),
            };
            session.Items.Add(item);
            f.Items.Add(item);
        }

        Assert.Equal("A1", await LevelAsync(f));
    }

    private static Task<string> LevelAsync(SelfStudyFixture f) =>
        SelfStudyHistory.PracticeLevelAsync(f.Context.Object, SelfStudyFixture.StudentId, "Vocabulary", Now, SelfStudyPolicy.Default,
            CancellationToken.None);
}
