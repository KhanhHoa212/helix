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
    public async Task Handle_SubsetRoundSubmission_GradesOnlyPlayedItemsAndPersistsUniqueDolphinCoinKey()
    {
        var deck = new PracticeDeck
        {
            Id = 6,
            Slug = "daily-life-coffee",
            Title = "Morning Coffee",
            Source = "System",
            IsPublished = true,
            Items =
            [
                new PracticeItem { Id = 11, DeckId = 6, OrderIndex = 1, EnglishText = "I would like an iced coffee.", VietnameseMeaning = "Tôi muốn cà phê đá." },
                new PracticeItem { Id = 12, DeckId = 6, OrderIndex = 2, EnglishText = "Keep the change, please.", VietnameseMeaning = "Cứ giữ tiền thừa." },
                new PracticeItem { Id = 13, DeckId = 6, OrderIndex = 3, EnglishText = "Unused third item.", VietnameseMeaning = "Mục 3." },
                new PracticeItem { Id = 14, DeckId = 6, OrderIndex = 4, EnglishText = "Unused fourth item.", VietnameseMeaning = "Mục 4." }
            ]
        };

        var dolphin = new StudentDolphin { Id = 50, StudentId = 10, CoinBalance = 100, CoinsEarnedTotal = 100 };
        var coinEntries = new List<DolphinCoinEntry>();
        var coinDbSet = coinEntries.BuildMockDbSet();
        coinDbSet.Setup(x => x.Add(It.IsAny<DolphinCoinEntry>())).Callback<DolphinCoinEntry>(coinEntries.Add);

        var attempts = new List<DictationGameAttempt>();
        var attemptsDbSet = attempts.BuildMockDbSet();
        attemptsDbSet.Setup(x => x.Add(It.IsAny<DictationGameAttempt>()))
            .Callback<DictationGameAttempt>(a =>
            {
                a.Id = 108;
                attempts.Add(a);
            });

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(new List<PracticeDeck> { deck }.BuildMockDbSet().Object);
        context.Setup(x => x.DictationGameAttempts).Returns(attemptsDbSet.Object);
        context.Setup(x => x.StudentDolphins).Returns(new List<StudentDolphin> { dolphin }.BuildMockDbSet().Object);
        context.Setup(x => x.DolphinCoinEntries).Returns(coinDbSet.Object);
        context.Setup(x => x.ExecuteDolphinPondAsync(
                It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.Setup(x => x.UtcNow).Returns(new DateTime(2026, 11, 20, 12, 0, 0, DateTimeKind.Utc));

        var handler = new SubmitDictationAttemptCommandHandler(context.Object, currentUser.Object, clock.Object);

        var result = await handler.Handle(
            new SubmitDictationAttemptCommand(
                DeckId: 6,
                GameMode: "ListenAndType",
                PlayStyle: "Challenge",
                BlankStrategy: "QuickFill",
                DurationSeconds: 30,
                HintsUsedCount: 0,
                HeartsRemaining: 5,
                IsCompleted: true,
                Items:
                [
                    new SubmitDictationItemInput(11, "I would like an iced coffee."),
                    new SubmitDictationItemInput(12, "Keep the change, please.")
                ]),
            CancellationToken.None);

        Assert.Equal(2, result.TotalItems);
        Assert.Equal(2, result.CorrectItems);
        Assert.Equal(100, result.AccuracyPercent);
        Assert.Equal(3, result.StarsEarned);
        Assert.Equal("S", result.RankGrade);
        Assert.Equal(40, result.CoinsEarned);
        Assert.Single(coinEntries);
        Assert.Equal("arcade:attempt:108", coinEntries[0].SourceKey);
        Assert.Equal(140, dolphin.CoinBalance);
    }

    [Fact]
    public async Task Handle_ZeroCorrectAnswers_AwardsZeroCoinsAndReplayingSameDeckOnlyPaysTopUp()
    {
        var deck = new PracticeDeck
        {
            Id = 7,
            Slug = "daily-life-coins",
            Title = "Coin Fair Play",
            Source = "System",
            IsPublished = true,
            Items =
            [
                new PracticeItem { Id = 21, DeckId = 7, OrderIndex = 1, EnglishText = "Hello world.", VietnameseMeaning = "Xin chào." },
                new PracticeItem { Id = 22, DeckId = 7, OrderIndex = 2, EnglishText = "Good morning.", VietnameseMeaning = "Chào buổi sáng." },
                new PracticeItem { Id = 23, DeckId = 7, OrderIndex = 3, EnglishText = "See you soon.", VietnameseMeaning = "Hẹn gặp lại." },
                new PracticeItem { Id = 24, DeckId = 7, OrderIndex = 4, EnglishText = "Thank you.", VietnameseMeaning = "Cảm ơn." },
                new PracticeItem { Id = 25, DeckId = 7, OrderIndex = 5, EnglishText = "Have a nice day.", VietnameseMeaning = "Chúc ngày vui vẻ." }
            ]
        };

        var dolphin = new StudentDolphin { Id = 51, StudentId = 10, CoinBalance = 100, CoinsEarnedTotal = 100 };
        var coinEntries = new List<DolphinCoinEntry>();
        var coinDbSet = coinEntries.BuildMockDbSet();
        coinDbSet.Setup(x => x.Add(It.IsAny<DolphinCoinEntry>())).Callback<DolphinCoinEntry>(coinEntries.Add);

        long nextId = 200;
        var attempts = new List<DictationGameAttempt>();
        var attemptsDbSet = attempts.BuildMockDbSet();
        attemptsDbSet.Setup(x => x.Add(It.IsAny<DictationGameAttempt>()))
            .Callback<DictationGameAttempt>(a =>
            {
                a.Id = ++nextId;
                attempts.Add(a);
            });

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(new List<PracticeDeck> { deck }.BuildMockDbSet().Object);
        context.Setup(x => x.DictationGameAttempts).Returns(attemptsDbSet.Object);
        context.Setup(x => x.StudentDolphins).Returns(new List<StudentDolphin> { dolphin }.BuildMockDbSet().Object);
        context.Setup(x => x.DolphinCoinEntries).Returns(coinDbSet.Object);
        context.Setup(x => x.ExecuteDolphinPondAsync(
                It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.Setup(x => x.UtcNow).Returns(new DateTime(2026, 11, 24, 3, 0, 0, DateTimeKind.Utc));

        var handler = new SubmitDictationAttemptCommandHandler(context.Object, currentUser.Object, clock.Object);

        // 1. Failing with 0 correct items awards 0 coins
        var zeroResult = await handler.Handle(
            new SubmitDictationAttemptCommand(
                DeckId: 7,
                GameMode: "ListenAndType",
                PlayStyle: "Challenge",
                BlankStrategy: "QuickFill",
                DurationSeconds: 10,
                HintsUsedCount: 0,
                HeartsRemaining: 0,
                IsCompleted: false,
                Items: [new SubmitDictationItemInput(21, "wrong"), new SubmitDictationItemInput(22, "wrong")]),
            CancellationToken.None);

        Assert.Equal(0, zeroResult.CoinsEarned);
        Assert.Equal(100, dolphin.CoinBalance);
        Assert.Empty(coinEntries);

        // 2. Scoring 80% awards 25 coins
        var passResult = await handler.Handle(
            new SubmitDictationAttemptCommand(
                DeckId: 7,
                GameMode: "ListenAndType",
                PlayStyle: "Challenge",
                BlankStrategy: "QuickFill",
                DurationSeconds: 30,
                HintsUsedCount: 0,
                HeartsRemaining: 4,
                IsCompleted: true,
                Items:
                [
                    new SubmitDictationItemInput(21, "Hello world."),
                    new SubmitDictationItemInput(22, "Good morning."),
                    new SubmitDictationItemInput(23, "See you soon."),
                    new SubmitDictationItemInput(24, "Thank you."),
                    new SubmitDictationItemInput(25, "wrong")
                ]),
            CancellationToken.None);

        Assert.Equal(25, passResult.CoinsEarned);
        Assert.Equal(125, dolphin.CoinBalance);

        // 3. Replaying same day at 100% only tops up the difference (40 - 25 = 15)
        var perfectResult = await handler.Handle(
            new SubmitDictationAttemptCommand(
                DeckId: 7,
                GameMode: "MeaningRecall",
                PlayStyle: "Challenge",
                BlankStrategy: "QuickFill",
                DurationSeconds: 30,
                HintsUsedCount: 0,
                HeartsRemaining: 5,
                IsCompleted: true,
                Items:
                [
                    new SubmitDictationItemInput(21, "Hello world."),
                    new SubmitDictationItemInput(22, "Good morning."),
                    new SubmitDictationItemInput(23, "See you soon."),
                    new SubmitDictationItemInput(24, "Thank you."),
                    new SubmitDictationItemInput(25, "Have a nice day.")
                ]),
            CancellationToken.None);

        Assert.Equal(15, perfectResult.CoinsEarned);
        Assert.Equal(140, dolphin.CoinBalance);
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

    [Fact]
    public async Task Handle_UnpaidPreAdoptionAttemptEarlierToday_DoesNotBlockPostAdoptionCoins()
    {
        var deck = new PracticeDeck
        {
            Id = 8,
            Slug = "daily-pre-adopt",
            Title = "Pre-Adoption",
            Source = "System",
            IsPublished = true,
            Items =
            [
                new PracticeItem { Id = 31, DeckId = 8, OrderIndex = 1, EnglishText = "Hello world.", VietnameseMeaning = "Xin chào." },
                new PracticeItem { Id = 32, DeckId = 8, OrderIndex = 2, EnglishText = "Good morning.", VietnameseMeaning = "Chào buổi sáng." }
            ]
        };

        var priorUnpaid = new DictationGameAttempt
        {
            Id = 501,
            StudentId = 10,
            DeckId = 8,
            GameMode = "ListenAndType",
            PlayStyle = "Challenge",
            BlankStrategy = "QuickFill",
            TotalItems = 2,
            CorrectItems = 2,
            AccuracyPercent = 100,
            CompletedAt = new DateTimeOffset(2026, 11, 24, 2, 0, 0, TimeSpan.Zero)
        };

        var dolphin = new StudentDolphin { Id = 55, StudentId = 10, CoinBalance = 0, CoinsEarnedTotal = 0 };
        var coinEntries = new List<DolphinCoinEntry>();
        var coinDbSet = coinEntries.BuildMockDbSet();
        coinDbSet.Setup(x => x.Add(It.IsAny<DolphinCoinEntry>())).Callback<DolphinCoinEntry>(coinEntries.Add);

        var attempts = new List<DictationGameAttempt> { priorUnpaid };
        var attemptsDbSet = attempts.BuildMockDbSet();
        attemptsDbSet.Setup(x => x.Add(It.IsAny<DictationGameAttempt>()))
            .Callback<DictationGameAttempt>(a =>
            {
                a.Id = 502;
                attempts.Add(a);
            });

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(new List<PracticeDeck> { deck }.BuildMockDbSet().Object);
        context.Setup(x => x.DictationGameAttempts).Returns(attemptsDbSet.Object);
        context.Setup(x => x.StudentDolphins).Returns(new List<StudentDolphin> { dolphin }.BuildMockDbSet().Object);
        context.Setup(x => x.DolphinCoinEntries).Returns(coinDbSet.Object);
        context.Setup(x => x.ExecuteDolphinPondAsync(
                It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.Setup(x => x.UtcNow).Returns(new DateTime(2026, 11, 24, 3, 0, 0, DateTimeKind.Utc));

        var handler = new SubmitDictationAttemptCommandHandler(context.Object, currentUser.Object, clock.Object);
        var result = await handler.Handle(
            new SubmitDictationAttemptCommand(
                DeckId: 8,
                GameMode: "MeaningRecall",
                PlayStyle: "Challenge",
                BlankStrategy: "QuickFill",
                DurationSeconds: 15,
                HintsUsedCount: 0,
                HeartsRemaining: 5,
                IsCompleted: true,
                Items:
                [
                    new SubmitDictationItemInput(31, "Hello world."),
                    new SubmitDictationItemInput(32, "Good morning.")
                ]),
            CancellationToken.None);

        Assert.Equal(40, result.CoinsEarned);
        Assert.Equal(40, dolphin.CoinBalance);
    }
}
