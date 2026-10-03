using Helix.Application.Features.Assessments.DTOs;

namespace Helix.Application.Features.Assessments;

/// <summary>
/// Deterministic per-attempt shuffling (anti-memorization).
/// Same attemptId always yields the same order (reload-safe);
/// different attempts get different orders.
/// </summary>
public static class AttemptShuffler
{
    public static IReadOnlyList<AttemptQuestionDto> Shuffle(long attemptId, IReadOnlyList<AttemptQuestionDto> questions)
    {
        var rng = new Random(unchecked((int)(attemptId ^ (attemptId >> 32))));

        var shuffled = questions.ToList();
        FisherYates(shuffled, rng);

        var result = new List<AttemptQuestionDto>(shuffled.Count);
        for (var i = 0; i < shuffled.Count; i++)
        {
            var q = shuffled[i];
            var options = q.Options.ToList();
            FisherYates(options, rng);
            result.Add(q with { Order = i, Options = options });
        }

        return result;
    }

    private static void FisherYates<T>(IList<T> list, Random rng)
    {
        for (var i = list.Count - 1; i > 0; i--)
        {
            var j = rng.Next(i + 1);
            (list[i], list[j]) = (list[j], list[i]);
        }
    }
}
