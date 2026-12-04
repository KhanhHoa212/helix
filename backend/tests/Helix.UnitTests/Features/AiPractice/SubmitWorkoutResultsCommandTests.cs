using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.SubmitWorkoutResults;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>What the answers of a multiple-choice practice set may change in the student's recorded mistakes.</summary>
public class SubmitWorkoutResultsCommandTests
{
    private const string SoundLine = "pronunciation:/z/: the sound is not clear yet";

    private static (SubmitWorkoutResultsCommandHandler Handler, StudentAiMemory Memory) Create(AiRecordedMistakeItem mistake)
    {
        var memory = new StudentAiMemory
        {
            StudentId = 10,
            LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload
            {
                RecordedMistakes = [mistake],
                ActiveWeaknesses = [SoundLine],
            }),
        };
        var db = new Mock<IApplicationDbContext>();
        db.Setup(d => d.StudentAiMemories).Returns(new List<StudentAiMemory> { memory }.BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 27, 3, 0, 0, DateTimeKind.Utc));
        return (new SubmitWorkoutResultsCommandHandler(db.Object, user.Object, clock.Object), memory);
    }

    // Correct yesterday: one more correct result today would master it, so a quiz must not be that result for a sound.
    private static AiRecordedMistakeItem OneCorrectAway(string id, string type, string tag) => new()
    {
        Id = id, MistakeType = type, GrammarRuleTag = tag, MasteryStatus = "Reviewing", PracticeCount = 1, CorrectCount = 1,
        ConsecutiveCorrectCount = 1, LastCorrectAt = new DateTimeOffset(2026, 11, 26, 3, 0, 0, TimeSpan.Zero),
    };

    [Fact]
    public async Task Handle_QuizAnswerOnAPronunciationMistake_LeavesItUnchanged()
    {
        var (handler, memory) = Create(OneCorrectAway("s1", "Pronunciation", "pronunciation:/z/"));

        var summary = await handler.Handle(new SubmitWorkoutResultsCommand([new("s1", true)]), CancellationToken.None);

        var payload = AiPracticeJson.Memory(memory.LearningMemoryJson);
        var sound = Assert.Single(payload.RecordedMistakes);
        Assert.Equal(("Reviewing", 1, 1), (sound.MasteryStatus, sound.PracticeCount, sound.ConsecutiveCorrectCount));
        Assert.Equal(SoundLine, Assert.Single(payload.ActiveWeaknesses));
        Assert.Empty(summary.NewlyMasteredTags);
    }

    [Fact]
    public async Task Handle_QuizAnswerOnAGrammarMistake_StillCountsTowardMastery()
    {
        var (handler, memory) = Create(OneCorrectAway("m1", "Grammar", "past-simple"));

        var summary = await handler.Handle(new SubmitWorkoutResultsCommand([new("m1", true)]), CancellationToken.None);

        Assert.Equal("Mastered", Assert.Single(AiPracticeJson.Memory(memory.LearningMemoryJson).RecordedMistakes).MasteryStatus);
        Assert.Equal("past-simple", Assert.Single(summary.NewlyMasteredTags));
    }
}
