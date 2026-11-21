using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.Queries.GetPracticeStages;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.DictationPractice;

public class GetPracticeStagesQueryHandlerTests
{
    [Fact]
    public async Task Handle_FiltersPrivateDecksOfOtherStudents_AndAggregatesBestStars()
    {
        var decks = new List<PracticeDeck>
        {
            new()
            {
                Id = 1,
                Slug = "a1-cafe",
                Title = "Morning Coffee",
                Description = "Cafe order",
                Category = "DailyLife",
                CefrLevel = "A1",
                TopicTag = "Cafe",
                Source = "System",
                SortOrder = 1,
                IsPublished = true,
                Items = [new PracticeItem { Id = 101 }]
            },
            new()
            {
                Id = 2,
                Slug = "ai-own",
                Title = "My Custom Job Prep",
                Description = "Own AI deck",
                Category = "Work",
                CefrLevel = "B1",
                TopicTag = "Job",
                Source = "AiGenerated",
                OwnerStudentId = 10,
                SortOrder = 0,
                IsPublished = true,
                Items = [new PracticeItem { Id = 102 }, new PracticeItem { Id = 103 }]
            },
            new()
            {
                Id = 3,
                Slug = "ai-other-student",
                Title = "Secret Other Deck",
                Description = "Other student AI deck",
                Category = "Work",
                CefrLevel = "B1",
                TopicTag = "Secret",
                Source = "AiGenerated",
                OwnerStudentId = 999,
                SortOrder = 0,
                IsPublished = true,
                Items = [new PracticeItem { Id = 104 }]
            }
        };

        var attempts = new List<DictationGameAttempt>
        {
            new()
            {
                Id = 1,
                StudentId = 10,
                DeckId = 1,
                GameMode = "ListenAndType",
                StarsEarned = 3,
                AccuracyPercent = 100,
                ScoreXp = 180,
                MaxCombo = 5,
                IsCompleted = true,
                CompletedAt = DateTimeOffset.UtcNow
            }
        };

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(decks.BuildMockDbSet().Object);
        context.Setup(x => x.DictationGameAttempts).Returns(attempts.BuildMockDbSet().Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var handler = new GetPracticeStagesQueryHandler(context.Object, currentUser.Object);

        var result = await handler.Handle(new GetPracticeStagesQuery(), CancellationToken.None);

        Assert.Equal(2, result.Stages.TotalCount);
        Assert.DoesNotContain(result.Stages.Items, d => d.Id == 3);
        var cafeStage = Assert.Single(result.Stages.Items, d => d.Id == 1);
        Assert.Equal(3, cafeStage.BestStarsListen);
        Assert.Equal(0, cafeStage.BestStarsMeaning);
        Assert.Equal(180, result.PlayerStats.TotalXp);
    }

    [Fact]
    public async Task Handle_WhenUnauthenticated_ThrowsUnauthorizedAccessException()
    {
        var context = new Mock<IApplicationDbContext>();
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(false);

        var handler = new GetPracticeStagesQueryHandler(context.Object, currentUser.Object);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            handler.Handle(new GetPracticeStagesQuery(), CancellationToken.None));
    }
}
