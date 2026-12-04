using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.Queries.GetDictationHistory;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.DictationPractice;

public class GetDictationHistoryQueryHandlerTests
{
    [Fact]
    public async Task Handle_DeserializesItemResultsAndFiltersByGameMode()
    {
        var deck = new PracticeDeck
        {
            Id = 5,
            Title = "Travel Essentials",
            CefrLevel = "A2",
            Slug = "travel",
            Category = "Travel",
            TopicTag = "Airport"
        };

        var attempts = new List<DictationGameAttempt>
        {
            new()
            {
                Id = 1,
                StudentId = 10,
                DeckId = 5,
                Deck = deck,
                GameMode = "ListenAndType",
                PlayStyle = "Challenge",
                BlankStrategy = "QuickFill",
                TotalItems = 2,
                CorrectItems = 1,
                AccuracyPercent = 50,
                ScoreXp = 35,
                MaxCombo = 1,
                StarsEarned = 1,
                RankGrade = "C",
                DurationSeconds = 20,
                IsCompleted = true,
                CompletedAt = DateTimeOffset.UtcNow,
                ItemResultsJson = """[{"itemId":101,"expectedText":"luggage","submittedText":"lugage","isCorrect":false,"vietnameseMeaning":"hành lý","grammarNote":null}]"""
            },
            new()
            {
                Id = 2,
                StudentId = 10,
                DeckId = 5,
                Deck = deck,
                GameMode = "MeaningRecall",
                PlayStyle = "Chill",
                BlankStrategy = "QuickFill",
                TotalItems = 2,
                CorrectItems = 2,
                AccuracyPercent = 100,
                ScoreXp = 90,
                MaxCombo = 2,
                StarsEarned = 3,
                RankGrade = "S",
                DurationSeconds = 15,
                IsCompleted = true,
                CompletedAt = DateTimeOffset.UtcNow.AddMinutes(-5),
                ItemResultsJson = "not-valid-json"
            }
        };

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.DictationGameAttempts).Returns(attempts.BuildMockDbSet().Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var handler = new GetDictationHistoryQueryHandler(context.Object, currentUser.Object);

        var listenResult = await handler.Handle(new GetDictationHistoryQuery(1, 10, "ListenAndType"), CancellationToken.None);
        var listenRow = Assert.Single(listenResult.Items);
        Assert.NotNull(listenRow.ItemResults);
        var wordItem = Assert.Single(listenRow.ItemResults!);
        Assert.Equal("luggage", wordItem.ExpectedText);
        Assert.False(wordItem.IsCorrect);

        var meaningResult = await handler.Handle(new GetDictationHistoryQuery(1, 10, "MeaningRecall"), CancellationToken.None);
        var meaningRow = Assert.Single(meaningResult.Items);
        Assert.NotNull(meaningRow.ItemResults);
        Assert.Empty(meaningRow.ItemResults!);
    }
}
