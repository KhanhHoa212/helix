namespace Helix.Application.Features.AiPractice.Common;

/// <summary>One finished listening quiz's first-try score.</summary>
public readonly record struct ListeningScore(int FirstTryCorrect, int TotalQuestions);

/// <summary>
/// Scoring rules shared by saving an attempt and listing results. Every quiz is written fresh, with a different number
/// of questions, so scores of two attempts are compared as a share of their own questions, never as raw counts.
/// </summary>
public static class ListeningScores
{
    /// <summary>
    /// The best attempt: the highest share right on the first try (3/3 beats 7/8). On the same share, the longer quiz
    /// wins (4/4 beats 2/2). The count and the total always come from that one attempt.
    /// </summary>
    public static ListeningScore? Best(IEnumerable<ListeningScore> scores)
    {
        ListeningScore? best = null;
        foreach (var score in scores)
        {
            if (score.TotalQuestions <= 0) continue;
            if (best is not { } current || IsBetter(score, current)) best = score;
        }
        return best;
    }

    private static bool IsBetter(ListeningScore candidate, ListeningScore current)
    {
        // Cross-multiplied so no rounding decides between two shares.
        var left = (long)candidate.FirstTryCorrect * current.TotalQuestions;
        var right = (long)current.FirstTryCorrect * candidate.TotalQuestions;
        return left != right ? left > right : candidate.TotalQuestions > current.TotalQuestions;
    }
}
