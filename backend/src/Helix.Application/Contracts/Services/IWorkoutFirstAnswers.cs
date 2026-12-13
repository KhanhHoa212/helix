namespace Helix.Application.Contracts.Services;

/// <summary>
/// The first option a student chose for each question of a mistake-review set, kept while the set's token lives. A question is checked
/// as soon as it is answered, and the check shows the right answer and the explanation; so a second try at the same question must not
/// count, and the set is graded by these first choices. Kept in memory: the API runs as one instance, and after a restart a set is
/// graded by what the browser sends, as it was before answers were checked one by one.
/// </summary>
public interface IWorkoutFirstAnswers
{
    /// <summary>Keeps <paramref name="optionId"/> as the question's first choice unless one is kept already, and returns the kept one.</summary>
    string Remember(string workoutId, string questionId, string optionId);

    /// <summary>The question's first choice, or null when it was never checked (or the server has restarted since).</summary>
    string? FirstChoice(string workoutId, string questionId);
}
