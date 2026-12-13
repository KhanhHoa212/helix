namespace Helix.Domain.Entities;

/// <summary>
/// One finished listening dictation: real sentences of a library video, heard one at a time and typed. Graded word by
/// word, so it is kept apart from <see cref="ListeningQuizAttempt"/> (a share of words, not of questions).
/// </summary>
public class ListeningDictationAttempt
{
    public long Id { get; set; }
    public long StudentId { get; set; }
    public User Student { get; set; } = null!;

    /// <summary>YouTube 11-character video id.</summary>
    public string VideoId { get; set; } = string.Empty;

    /// <summary>The dictation this attempt grades (from its token). Unique per student, so it is saved once.</summary>
    public string DictationId { get; set; } = string.Empty;

    /// <summary>The student's listening level the sentences were picked for.</summary>
    public string CefrLevel { get; set; } = string.Empty;

    public int TotalSentences { get; set; }
    /// <summary>Sentences right under the dictation rule (at most one mistake in six words).</summary>
    public int CorrectSentences { get; set; }
    public int TotalWords { get; set; }
    public int CorrectWords { get; set; }

    /// <summary>Per sentence: what was typed and each word's grade (see <c>ListeningDictationSentenceResultDto</c>).</summary>
    public string AnswersJson { get; set; } = "[]";

    public DateTimeOffset CreatedAt { get; set; }
}
