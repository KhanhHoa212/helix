using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond;
using Helix.Application.Features.DolphinPond.Commands.CheckInPond;
using Helix.Application.Features.DolphinPond.Commands.ClaimPondRewards;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.DolphinPond;

public class PondRewardTests
{
    [Theory]
    [InlineData(0, 0)]
    [InlineData(2, 0)]
    [InlineData(3, 80)]
    [InlineData(100, 1050)]
    public void PracticeCoins_MeaningfulExchanges_RewardHasNoMinuteOrDailyCap(int count, int expected)
    {
        Assert.Equal(expected, PondCatalog.PracticeCoins(Turns(count)));
    }

    [Fact]
    public void PracticeCoins_CopiedShortSilentOrUnverifiedMessages_DoNotMintCoins()
    {
        var turns = new List<AiPracticeTurn>
        {
            new() { Role = "user", Content = "I like learning English", FeedbackJson = "{}" },
            new() { Role = "user", Content = " I LIKE learning English!!! ", FeedbackJson = "{}" },
            new() { Role = "user", Content = "[No speech detected]", FeedbackJson = "{}" },
            new() { Role = "user", Content = "Hello", FeedbackJson = "{}" },
            new() { Role = "user", Content = "This was never evaluated" },
            new() { Role = "assistant", Content = "I can help you", FeedbackJson = "{}" },
        };
        Assert.Equal(0, PondCatalog.PracticeCoins(turns));
    }

    // The daily reward is for studying, not for opening the web: a visit without study records nothing, and it takes no pond lock.
    [Fact]
    public async Task CheckIn_WithoutStudyToday_RecordsNothingAndTakesNoLock()
    {
        var f = new Fixture();
        f.Adopt();

        var result = await f.CheckIn();

        Assert.Equal((0, 0, false, 0), (result.NewLoginCoins, result.CreditedCoins, result.StudiedToday, result.Streak));
        Assert.Empty(f.Days);
        f.Db.Verify(d => d.ExecuteDolphinPondAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task CheckIn_BeforeAdoption_SavesStudyDayCoinsAndNeverPaysTwice()
    {
        var f = new Fixture();
        f.Study();
        var first = await f.CheckIn();
        var repeat = await f.CheckIn();
        Assert.Equal(15, first.NewLoginCoins);
        Assert.Equal(15, first.PendingCoins);
        Assert.Null(first.CoinBalance);
        Assert.Equal((1, 1, true), (first.Streak, first.StreakDay, first.StudiedToday));
        Assert.Equal(0, repeat.NewLoginCoins);
        Assert.Equal(15, repeat.PendingCoins);
        Assert.True(repeat.StudiedToday);
        Assert.Single(f.Days);
        Assert.Empty(f.Entries);
    }

    [Fact]
    public async Task CheckIn_SeveralStudyDaysBeforeAdoption_PaysAccumulatedDaysOnceToOwner()
    {
        var f = new Fixture();
        f.Study();
        await f.CheckIn();
        f.Now = f.Now.AddDays(1);
        f.Study();
        await f.CheckIn();
        f.Days.Add(new() { StudentId = 8, Date = new(2026, 11, 15), Streak = 1, Coins = 999 });
        f.Adopt();
        var payout = await f.CheckIn();
        Assert.Equal(35, payout.CreditedCoins);
        Assert.Equal(35, payout.CoinBalance);
        Assert.Equal(0, payout.PendingCoins);
        Assert.Equal(0, (await f.CheckIn()).CreditedCoins);
        Assert.False(f.Days.Single(d => d.StudentId == 8).Paid);
        Assert.Equal(2, f.Entries.Count);
    }

    [Fact]
    public async Task CheckIn_VietnamMidnight_StartsNewDayAndStreakWithoutLoggingOut()
    {
        var f = new Fixture { Now = new(2026, 11, 15, 16, 59, 59, DateTimeKind.Utc) };
        f.Adopt();
        f.Study();
        await f.CheckIn();
        f.Now = f.Now.AddSeconds(1);
        f.Study();
        var next = await f.CheckIn();
        Assert.Equal(20, next.NewLoginCoins);
        Assert.Equal(new DateOnly(2026, 11, 16), f.Dolphins.Single().LastCheckInDate);
        f.Now = f.Now.AddDays(2);
        f.Study();
        Assert.Equal(15, (await f.CheckIn()).NewLoginCoins);
    }

    // A study day the page did not see (it was closed before its next check) is still paid later, with the streak that day reached; today,
    // not studied yet, does not break the streak.
    [Fact]
    public async Task CheckIn_AStudyDayThePageMissed_IsRecordedLaterWithItsStreak()
    {
        var f = new Fixture();
        f.Adopt();
        f.Study();
        await f.CheckIn();
        f.Now = f.Now.AddDays(1);
        f.Study(); // the 16th: studied, never checked
        f.Now = f.Now.AddDays(1);

        var missed = await f.CheckIn();

        Assert.Equal((20, false, 2, 2), (missed.NewLoginCoins, missed.StudiedToday, missed.Streak, missed.StreakDay));
        Assert.Equal(new DateOnly(2026, 11, 16), f.Days.Max(d => d.Date));
        f.Study();
        Assert.Equal(25, (await f.CheckIn()).NewLoginCoins);
    }

    // Back-filling stops at a week, and never reaches before a day already recorded (a day of the old one-row-per-visit rule included).
    [Fact]
    public async Task CheckIn_BackFill_StaysWithinAWeekAndAfterTheLatestRecordedDay()
    {
        var f = new Fixture();
        f.Adopt();
        f.Study(daysAgo: 9);
        f.Study(daysAgo: 4);
        f.Days.Add(new() { StudentId = 7, Date = new(2026, 11, 12), Streak = 3, Coins = 25, Paid = true });
        f.Study(daysAgo: 1);

        var result = await f.CheckIn();

        Assert.Equal(15, result.NewLoginCoins);
        Assert.Equal([new DateOnly(2026, 11, 12), new DateOnly(2026, 11, 14)], f.Days.Select(d => d.Date).Order());
    }

    // Homework handed in makes a study day like any practice (its hand-in time is read), but grades and attendance are never read.
    [Fact]
    public async Task Claim_CompletedAiSessionsOnly_PaysEveryEligibleSessionOnceWithoutReadingGradesOrAttendance()
    {
        var f = new Fixture();
        f.Adopt();
        f.Practice.AddRange(Enumerable.Range(1, 8).Select(id => Session(id, f.Now)));
        f.Practice.Add(Session(20, f.Now, "Active"));
        f.Practice.Add(Session(21, f.Now, "Abandoned"));
        var other = Session(22, f.Now); other.StudentId = 8; f.Practice.Add(other);
        var incomplete = Session(23, f.Now); incomplete.Turns = Turns(1); f.Practice.Add(incomplete);
        var summaryMissing = Session(24, f.Now); summaryMissing.SummaryFeedbackJson = null; f.Practice.Add(summaryMissing);
        var first = await f.Claim();
        Assert.Equal(15 + 8 * 80, first.TotalAdded);
        Assert.Equal(8, f.Entries.Count(e => e.SourceType == "practice"));
        Assert.Equal(0, (await f.Claim()).TotalAdded);
        f.Db.VerifyGet(d => d.AttendanceRecords, Times.Never);
        f.Db.VerifyGet(d => d.Grades, Times.Never);
    }

    private static List<AiPracticeTurn> Turns(int count) => Enumerable.Range(0, count)
        .Select(i => new AiPracticeTurn { Role = "user", Content = $"I am practising sentence {i}",
            FeedbackJson = "{}", CreatedAt = new(2026, 11, 15, 6, 0, 0, TimeSpan.Zero) }).ToList();

    private static AiPracticeSession Session(long id, DateTime now, string status = "Completed") => new()
    {
        Id = id, StudentId = 7, Status = status, CreatedAt = new(now.AddHours(-1), TimeSpan.Zero),
        CompletedAt = new(now, TimeSpan.Zero), SummaryFeedbackJson = "{}", OverallScore = 50, Turns = Turns(3),
    };

    [Fact]
    public async Task CheckIn_SeventhDay_OpensWeeklyChestWithARankSkinOnce()
    {
        var f = new Fixture();
        f.Adopt();
        PondLoginResult last = null!;
        for (var day = 0; day < 7; day++)
        {
            f.Study();
            last = await f.CheckIn();
            f.Now = f.Now.AddDays(1);
        }
        Assert.Equal(7, last.Streak);
        Assert.Equal(7, last.StreakDay);
        Assert.Equal("sunset", last.ChestSkin);
        Assert.Equal(50, last.NewLoginCoins);
        Assert.Contains(f.Inventory, i => i.ItemKey == "sunset" && i.Quantity == 1);
        Assert.Single(f.Entries, e => e.SourceType == "checkin-chest");
        Assert.Equal(215, f.Dolphins[0].CoinBalance);

        f.Now = f.Now.AddDays(-1);
        var again = await f.CheckIn();
        Assert.Null(again.ChestSkin);
        Assert.Single(f.Entries, e => e.SourceType == "checkin-chest");
    }

    [Fact]
    public async Task Claim_UnpaidArcadeAttemptsBeforeAdoption_CreditsDailyCapOnce()
    {
        var f = new Fixture();
        var utcPlay = new DateTimeOffset(2026, 11, 15, 5, 0, 0, TimeSpan.Zero);
        f.ArcadeAttempts.Add(new()
        {
            Id = 301,
            StudentId = 7,
            DeckId = 10,
            GameMode = "ListenAndType",
            PlayStyle = "Challenge",
            BlankStrategy = "QuickFill",
            TotalItems = 5,
            CorrectItems = 4,
            AccuracyPercent = 80,
            CompletedAt = utcPlay,
        });
        f.ArcadeAttempts.Add(new()
        {
            Id = 302,
            StudentId = 7,
            DeckId = 10,
            GameMode = "MeaningRecall",
            PlayStyle = "Challenge",
            BlankStrategy = "QuickFill",
            TotalItems = 5,
            CorrectItems = 5,
            AccuracyPercent = 100,
            CompletedAt = utcPlay.AddMinutes(5),
        });

        Assert.Equal(40, await ArcadeRewards.PendingAsync(f.Db.Object, 7, default));

        f.Adopt();
        var firstClaim = await f.Claim();

        Assert.Contains(f.Entries, e => e.SourceType == "ArcadeGame" && e.SourceKey == "arcade:attempt:302" && e.Amount == 40);
        Assert.Equal(15 + 40, firstClaim.TotalAdded);
        Assert.Equal(0, (await f.Claim()).TotalAdded);
    }

    private sealed class Fixture
    {
        public DateTime Now = new(2026, 11, 15, 7, 0, 0, DateTimeKind.Utc);
        public readonly Mock<IApplicationDbContext> Db = new();
        public readonly Mock<ICurrentUserService> User = new();
        public readonly Mock<IDateTimeService> Clock = new();
        public readonly List<StudentDolphin> Dolphins = [];
        public readonly List<DolphinLoginDay> Days = [];
        public readonly List<DolphinCoinEntry> Entries = [];
        public readonly List<AiPracticeSession> Practice = [];
        public readonly List<DolphinInventoryItem> Inventory = [];
        public readonly List<DictationGameAttempt> ArcadeAttempts = [];
        public Fixture()
        {
            User.SetupGet(u => u.UserId).Returns("7");
            Clock.SetupGet(c => c.UtcNow).Returns(() => Now);
            Db.SetupGet(d => d.StudentDolphins).Returns(MockDbSetFactory.Create(Dolphins).Object);
            Db.SetupGet(d => d.DolphinLoginDays).Returns(MockDbSetFactory.Create(Days).Object);
            Db.SetupGet(d => d.DolphinCoinEntries).Returns(MockDbSetFactory.Create(Entries).Object);
            Db.SetupGet(d => d.DolphinInventoryItems).Returns(MockDbSetFactory.Create(Inventory).Object);
            Db.SetupGet(d => d.AiPracticeSessions).Returns(MockDbSetFactory.Create(Practice).Object);
            Db.SetupGet(d => d.VocabTestAttempts).Returns(MockDbSetFactory.Create<VocabTestAttempt>([]).Object);
            Db.SetupGet(d => d.VocabStudySessions).Returns(MockDbSetFactory.Create<VocabStudySession>([]).Object);
            Db.SetupGet(d => d.DictationGameAttempts).Returns(MockDbSetFactory.Create(ArcadeAttempts).Object);
            Db.Setup(d => d.ExecuteDolphinPondAsync(7, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
        private long _nextSession = 1000;
        /// <summary>A finished AI practice call <paramref name="daysAgo"/> days before now: a study day.</summary>
        public void Study(int daysAgo = 0) => Practice.Add(Session(++_nextSession, Now.AddDays(-daysAgo)));
        public void Adopt() => Dolphins.Add(new() { Id = 1, StudentId = 7, Name = "Phin", Species = "orca",
            WeightGrams = 5000, GrowthLevel = 1, WeightUpdatedOn = new(2026, 11, 15), CreatedAt = new(Now.AddHours(-2), TimeSpan.Zero) });
        public Task<PondLoginResult> CheckIn() => new CheckInPondCommandHandler(Db.Object, User.Object, Clock.Object).Handle(new(), default);
        public Task<Helix.Application.Features.DolphinPond.DTOs.PondClaimResultDto> Claim() =>
            new ClaimPondRewardsCommandHandler(Db.Object, User.Object, Clock.Object).Handle(new(), default);
    }
}
