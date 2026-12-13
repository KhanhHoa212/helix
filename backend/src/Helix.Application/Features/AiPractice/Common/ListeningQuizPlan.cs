using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>How many of the questions asked for should be easy, medium and hard, relative to the student's level.</summary>
public sealed record ListeningDifficultyMix(int Easy, int Medium, int Hard)
{
    public int Total => Easy + Medium + Hard;
}

/// <summary>
/// How many of the questions asked for are of each kind (see <see cref="ListeningQuizRules"/>), so a quiz mixes
/// understanding the meaning with hearing the exact words.
/// </summary>
public sealed record ListeningKindMix(int MultipleChoice, int WordChoice, int GapFill, int Dictation, int Order)
{
    public int Total => MultipleChoice + WordChoice + GapFill + Dictation + Order;

    /// <summary>The same mix without dictation (its questions become multiple choice), for a transcript that cannot be trusted word for word.</summary>
    public ListeningKindMix WithoutDictation() => this with { MultipleChoice = MultipleChoice + Dictation, Dictation = 0 };
}

/// <summary>What one listening quiz asks for: how many questions end up in the quiz, how hard they are and of which kinds.</summary>
/// <param name="QuestionCount">Questions the student gets.</param>
/// <param name="CandidateCount">Questions the AI writes, a few more than needed so the reviewer can drop weak ones.</param>
/// <param name="Mix">Difficulty of the <paramref name="CandidateCount"/> questions the AI writes.</param>
/// <param name="Kinds">Kinds of the <paramref name="CandidateCount"/> questions the AI writes.</param>
public sealed record ListeningQuizPlan(int QuestionCount, int CandidateCount, ListeningDifficultyMix Mix, ListeningKindMix Kinds);

/// <summary>
/// Draws a listening quiz's size, difficulty and kinds at random, around what suits the student's listening level (see
/// <see cref="ListeningLevel"/>), so two tries at the same video are not the same quiz. The video's length sets the
/// starting count (about one question per 50 seconds); the level moves it and sets how the difficulty and the kinds are
/// spread. The numbers are a starting point nobody has calibrated yet.
/// </summary>
public static class ListeningQuizPlanner
{
    /// <summary>
    /// Per level: how far the count may move from the length-based count, the most questions, the odds (percent) of easy /
    /// medium / hard, and the odds of each kind.
    /// </summary>
    private sealed record Profile(int MinShift, int MaxShift, int Cap, int Easy, int Medium, int Hard, KindOdds Kinds);

    /// <summary>Percent odds of multiple choice, word choice, gap fill, dictation and order (they add up to 100).</summary>
    private sealed record KindOdds(int MultipleChoice, int WordChoice, int GapFill, int Dictation, int Order);

    // Beginners hear single words more (word choice, gap fill); advanced students get more meaning and order.
    // Typing whole sentences is its own mode now (ListeningDictation), so a quiz writes no dictation questions; quizzes
    // and keys written before still grade them.
    private static readonly Profile Beginner = new(-1, 0, 5, 65, 30, 5, new(30, 30, 30, 0, 10));
    private static readonly Profile Intermediate = new(-1, 1, 7, 30, 50, 20, new(40, 15, 25, 0, 20));
    private static readonly Profile UpperIntermediate = new(0, 1, ListeningQuizRules.MaxQuestions, 15, 50, 35, new(50, 10, 20, 0, 20));
    private static readonly Profile Advanced = new(0, 1, ListeningQuizRules.MaxQuestions, 5, 40, 55, new(55, 5, 15, 0, 25));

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

        var odds = profile.Kinds;
        int choice = 0, word = 0, gap = 0, dictation = 0, order = 0;
        for (var i = 0; i < candidates; i++)
        {
            var roll = random.Next(100);
            if ((roll -= odds.MultipleChoice) < 0) choice++;
            else if ((roll -= odds.WordChoice) < 0) word++;
            else if ((roll -= odds.GapFill) < 0) gap++;
            else if ((roll -= odds.Dictation) < 0) dictation++;
            else order++;
        }

        return new ListeningQuizPlan(
            count,
            candidates,
            new ListeningDifficultyMix(easy, medium, hard),
            new ListeningKindMix(choice, word, gap, dictation, order));
    }
}
