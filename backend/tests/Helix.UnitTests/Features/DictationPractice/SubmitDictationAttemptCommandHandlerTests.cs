using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.Commands.SubmitDictationAttempt;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.DictationPractice;

public class SubmitDictationAttemptCommandHandlerTests
{
    [Fact]
    public async Task Handle_ValidSubmission_GradesAuthoritatively_AwardsStarsAndXp()
    {
        var deck = new PracticeDeck
        {
            Id = 5,
            Slug = "a1-cafe",
            Title = "Cafe",
            Source = "System",
            IsPublished = true,
            Items =
            [
                new PracticeItem { Id = 1, DeckId = 5, OrderIndex = 1, EnglishText = "I would like a coffee.", VietnameseMeaning = "Tôi muốn một ly cà phê." },
                new PracticeItem { Id = 2, DeckId = 5, OrderIndex = 2, EnglishText = "Can I pay by card?", VietnameseMeaning = "Tôi trả bằng thẻ được không?" },
                new PracticeItem { Id = 3, DeckId = 5, OrderIndex = 3, EnglishText = "Keep the change, please.", VietnameseMeaning = "Cứ giữ tiền thừa nhé." }
            ]
        };

        var decks = new List<PracticeDeck> { deck };
        var attempts = new List<DictationGameAttempt>();
        var attemptsDbSet = attempts.BuildMockDbSet();
        attemptsDbSet.Setup(x => x.Add(It.IsAny<DictationGameAttempt>()))
            .Callback<DictationGameAttempt>(a =>
            {
                a.Id = 42;
                attempts.Add(a);
            });

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(decks.BuildMockDbSet().Object);
        context.Setup(x => x.DictationGameAttempts).Returns(attemptsDbSet.Object);
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.Setup(x => x.UtcNow).Returns(new DateTime(2026, 11, 11, 12, 0, 0, DateTimeKind.Utc));

        var handler = new SubmitDictationAttemptCommandHandler(context.Object, currentUser.Object, clock.Object);

        var command = new SubmitDictationAttemptCommand(
            DeckId: 5,
            GameMode: "ListenAndType",
            PlayStyle: "Challenge",
            BlankStrategy: "QuickFill",
            DurationSeconds: 45,
            HintsUsedCount: 0,
            HeartsRemaining: 5,
            IsCompleted: true,
            Items:
            [
                new SubmitDictationItemInput(1, "i'd like a coffee", UsedSpeedBonus: true),
                new SubmitDictationItemInput(2, "can i pay by card", UsedSpeedBonus: true),
                new SubmitDictationItemInput(3, "keep the change please", UsedSpeedBonus: false)
            ]);

        var result = await handler.Handle(command, CancellationToken.None);

        Assert.Equal(42, result.AttemptId);
        Assert.Equal(3, result.CorrectItems);
        Assert.Equal(100, result.AccuracyPercent);
        Assert.Equal(3, result.StarsEarned);
        Assert.Equal("S", result.RankGrade);
        Assert.Equal(3, result.MaxCombo);
        Assert.True(result.IsNewBestStars);
        Assert.Equal(60, result.BaseXp); // 3 * 20
        Assert.Equal(15, result.ComboBonusXp); // combo 2 (+5) + combo 3 (+10)
        Assert.Equal(10, result.SpeedBonusXp); // 2 * 5
        Assert.Equal(50, result.ClearBonusXp); // 3 stars
        Assert.Equal(135, result.ScoreXp);
        Assert.Contains("first_quest", result.NewlyUnlockedBadges);
        Assert.Contains("perfectionist", result.NewlyUnlockedBadges);
    }

    [Fact]
    public async Task Handle_ChallengeWithZeroHearts_ForcesFailedCompletionAndZeroStars()
    {
        var deck = new PracticeDeck
        {
            Id = 5,
            Slug = "a1-cafe",
            Title = "Cafe",
            Source = "System",
            IsPublished = true,
            Items =
            [
                new PracticeItem { Id = 1, DeckId = 5, OrderIndex = 1, EnglishText = "Hello world.", VietnameseMeaning = "Xin chào." }
            ]
        };

        var attempts = new List<DictationGameAttempt>();
        var attemptsDbSet = attempts.BuildMockDbSet();
        attemptsDbSet.Setup(x => x.Add(It.IsAny<DictationGameAttempt>()));

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(new List<PracticeDeck> { deck }.BuildMockDbSet().Object);
        context.Setup(x => x.DictationGameAttempts).Returns(attemptsDbSet.Object);
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.Setup(x => x.UtcNow).Returns(new DateTime(2026, 11, 11, 12, 0, 0, DateTimeKind.Utc));

        var handler = new SubmitDictationAttemptCommandHandler(context.Object, currentUser.Object, clock.Object);

        var result = await handler.Handle(new SubmitDictationAttemptCommand(
            DeckId: 5,
            GameMode: "MeaningRecall",
            PlayStyle: "Challenge",
            BlankStrategy: "QuickFill",
            DurationSeconds: 20,
            HintsUsedCount: 0,
            HeartsRemaining: 0,
            IsCompleted: true,
            Items: [new SubmitDictationItemInput(1, "hello world")]), CancellationToken.None);

        Assert.False(result.IsCompleted);
        Assert.Equal(0, result.StarsEarned);
        Assert.Equal("C", result.RankGrade);
    }

    [Fact]
    public async Task Handle_WhenDeckBelongsToAnotherStudent_ThrowsNotFoundException()
    {
        var deck = new PracticeDeck
        {
            Id = 99,
            Slug = "ai-other",
            Title = "Private",
            Source = "AiGenerated",
            OwnerStudentId = 888,
            IsPublished = true,
            Items = [new PracticeItem { Id = 1, EnglishText = "Test", VietnameseMeaning = "Thử" }]
        };

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(new List<PracticeDeck> { deck }.BuildMockDbSet().Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();

        var handler = new SubmitDictationAttemptCommandHandler(context.Object, currentUser.Object, clock.Object);

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(
            new SubmitDictationAttemptCommand(99, "ListenAndType", "Challenge", "QuickFill", 10, 0, 5, true,
                [new SubmitDictationItemInput(1, "test")]),
            CancellationToken.None));
    }
}
