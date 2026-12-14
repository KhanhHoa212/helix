namespace Helix.Application.Contracts.Services;

/// <summary>One question of a class exercise, as the topic tagger sees it: no ids of files, no points, nothing about the student.</summary>
/// <param name="Answers">The accepted answers in words (option texts for a choice question).</param>
public sealed record ExerciseTopicQuestion(
    string Id,
    string Kind,
    string Prompt,
    string? Context,
    IReadOnlyList<string> Options,
    IReadOnlyList<string> Answers);

/// <summary>
/// What the tagger chose. <see cref="Topics"/> has every question sent, with a specific topic code or null (none fits, or the answer
/// named a topic that is not on the list); it is null when the call failed, and <see cref="ErrorCode"/> says why.
/// </summary>
public sealed record ExerciseTopicTagging(string? Model, IReadOnlyDictionary<string, string?>? Topics, string? ErrorCode)
{
    public bool Succeeded => Topics is not null;

    public static ExerciseTopicTagging Failed(string? model, string errorCode) => new(model, null, errorCode);
}

/// <summary>
/// Chooses, in one AI call, the grammar, vocabulary or reading topic each question of a class exercise practises (learning-profile plan,
/// slice 4.3). The topics come from the shared list (<c>ClassExerciseTopics.Taggable</c>), so a class exercise counts toward the same
/// topics as speaking mistakes and self-study.
/// </summary>
public interface IExerciseTopicTagger
{
    Task<ExerciseTopicTagging> TagAsync(IReadOnlyList<ExerciseTopicQuestion> questions, CancellationToken cancellationToken);
}
