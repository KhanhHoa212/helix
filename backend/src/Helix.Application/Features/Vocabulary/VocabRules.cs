namespace Helix.Application.Features.Vocabulary;

/// <summary>
/// Coin and fair-play rules for the vocabulary game. Coins are unlimited across lessons;
/// each lesson pays a bounded amount per Vietnam day so replaying one easy lesson cannot farm coins.
/// </summary>
public static class VocabRules
{
    // Study time: only minutes with real card interaction count.
    public const int StudyCoinsPerMinute = 2;
    public const int MaxStudyMinutesPerLessonPerDay = 30;
    /// <summary>A heartbeat closer than this to the previous one adds no time.</summary>
    public const int MinPingGapSeconds = 5;
    /// <summary>The most time one heartbeat can add.</summary>
    public const int MaxCreditPerPingSeconds = 20;
    /// <summary>A gap longer than this means the student walked away; it adds nothing.</summary>
    public const int IdleCutoffSeconds = 60;

    // Tests: graded on the server.
    public const int CoinsPerCorrect = 3;
    public const int PassPercent = 80;
    public const int PassBonus = 10;
    public const int PerfectBonus = 10;
    public const int AttemptLifetimeMinutes = 30;
    /// <summary>Finishing faster than this per question earns no coins.</summary>
    public const int MinSecondsPerQuestion = 2;

    public static int MaxTestCoins(int questions) => questions * CoinsPerCorrect + PassBonus + PerfectBonus;

    /// <summary>Coins a finished test is worth before the daily per-lesson top-up rule.</summary>
    public static int TestCoins(int correct, int total)
    {
        if (total <= 0 || correct <= 0) return 0;
        var coins = correct * CoinsPerCorrect;
        if (correct * 100 >= total * PassPercent) coins += PassBonus;
        if (correct == total) coins += PerfectBonus;
        return coins;
    }

    /// <summary>
    /// A retry the same day only pays the improvement over what the lesson already paid today,
    /// so the most a lesson can pay per day is one perfect score.
    /// </summary>
    public static int TopUp(int earned, int alreadyPaidToday) => Math.Max(0, earned - alreadyPaidToday);

    /// <summary>Stars for a lesson from its best score.</summary>
    public static int Stars(int bestCorrect, int total) =>
        total <= 0 || bestCorrect <= 0 ? 0
        : bestCorrect == total ? 3
        : bestCorrect * 100 >= total * PassPercent ? 2
        : bestCorrect * 2 >= total ? 1
        : 0;

    /// <summary>Seconds a heartbeat adds, given the time since the previous activity.</summary>
    public static int PingCredit(TimeSpan sinceLastActivity)
    {
        var seconds = (int)Math.Floor(sinceLastActivity.TotalSeconds);
        if (seconds < MinPingGapSeconds || seconds > IdleCutoffSeconds) return 0;
        return Math.Min(seconds, MaxCreditPerPingSeconds);
    }

    /// <summary>Concurrent sittings share elapsed time instead of multiplying study rewards.</summary>
    public static int PingCredit(TimeSpan sinceSessionActivity, TimeSpan sinceAnyActivity) =>
        Math.Min(PingCredit(sinceSessionActivity), Math.Max(0, (int)Math.Floor(sinceAnyActivity.TotalSeconds)));

    /// <summary>Whole minutes this session may still pay, after other sessions of the same lesson today.</summary>
    public static int RewardedMinutes(int activeSeconds, int otherSessionsMinutesToday) =>
        Math.Max(0, Math.Min(activeSeconds / 60, MaxStudyMinutesPerLessonPerDay - otherSessionsMinutesToday));

    /// <summary>A word counts as remembered after two correct answers in a row.</summary>
    public const int RememberedStreak = 2;
}
