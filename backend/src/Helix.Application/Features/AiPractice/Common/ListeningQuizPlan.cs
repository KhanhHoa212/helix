using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>How many of the questions asked for should be easy, medium and hard, relative to the student's level.</summary>
public sealed record ListeningDifficultyMix(int Easy, int Medium, int Hard)
{
    public int Total => Easy + Medium + Hard;
}

/// <summary>What one listening quiz asks for: how many questions end up in the quiz and how hard they are.</summary>
/// <param name="QuestionCount">Questions the student gets.</param>
/// <param name="CandidateCount">Questions the AI writes, a few more than needed so the reviewer can drop weak ones.</param>
/// <param name="Mix">Difficulty of the <paramref name="CandidateCount"/> questions the AI writes.</param>
public sealed record ListeningQuizPlan(int QuestionCount, int CandidateCount, ListeningDifficultyMix Mix);

/// <summary>
/// Draws a listening quiz's size and difficulty at random, around what suits the student's listening level (see
/// <see cref="ListeningLevel"/>), so two tries at the same video are not the same quiz. The video's length sets the
/// starting count (about one question per 50 seconds); the level moves it and sets how the difficulty is spread.
/// The numbers are a starting point nobody has calibrated yet.
/// </summary>
public static class ListeningQuizPlanner
{
    /// <summary>Per level: how far the count may move from the length-based count, the most questions, and the odds (percent) of easy / medium / hard.</summary>
    private sealed record Profile(int MinShift, int MaxShift, int Cap, int Easy, int Medium, int Hard);

    // Beginners get a quiz that stops the video a little less often and is mostly easy; advanced students get more, harder questions.
    private static readonly Profile Beginner = new(-1, 0, 5, 65, 30, 5);
    private static readonly Profile Intermediate = new(-1, 1, 7, 30, 50, 20);
    private static readonly Profile UpperIntermediate = new(0, 1, ListeningQuizRules.MaxQuestions, 15, 50, 35);
    private static readonly Profile Advanced = new(0, 1, ListeningQuizRules.MaxQuestions, 5, 40, 55);

    private static Profile ProfileFor(string? level) => ListeningLevel.Normalize(level) switch
    {
        "A1" or "A2" => Beginner,
        "B1" => Intermediate,
        "B2" => UpperIntermediate,
        "C1" or "C2" => Advanced,
        _ => Beginner
    };

    public static ListeningQuizPlan Create(string? level, double coveredSeconds, Random random)
    {
        var profile = ProfileFor(level);
        var count = Math.Clamp(
            ListeningQuizRules.QuestionCountFor(coveredSeconds) + random.Next(profile.MinShift, profile.MaxShift + 1),
            ListeningQuizRules.MinQuestions,
            profile.Cap);
        var candidates = ListeningQuizRules.CandidateCountFor(count);

        int easy = 0, medium = 0, hard = 0;
        for (var i = 0; i < candidates; i++)
        {
            var roll = random.Next(100);
            if (roll < profile.Easy) easy++;
            else if (roll < profile.Easy + profile.Medium) medium++;
            else hard++;
        }
        return new ListeningQuizPlan(count, candidates, new ListeningDifficultyMix(easy, medium, hard));
    }
}
