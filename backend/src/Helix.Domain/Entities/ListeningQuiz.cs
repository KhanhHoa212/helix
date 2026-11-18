namespace Helix.Domain.Entities;

/// <summary>
/// Comprehension questions an AI wrote for one YouTube video, from the video's own captions.
/// One quiz per video, shared by every student, so the AI is asked only once per video.
/// </summary>
public class ListeningQuiz
{
    public long Id { get; set; }

    /// <summary>YouTube 11-character video id (unique).</summary>
    public string VideoId { get; set; } = string.Empty;

    public string Title { get; set; } = string.Empty;
    public string ChannelTitle { get; set; } = string.Empty;

    /// <summary>Long videos are only quizzed up to this point.</summary>
    public double CoveredUntilSeconds { get; set; }
    public bool CoversWholeVideo { get; set; }

    /// <summary>The checked questions, with the sentence and time each answer comes from.</summary>
    public string QuestionsJson { get; set; } = "[]";

    public DateTimeOffset CreatedAt { get; set; }
}
