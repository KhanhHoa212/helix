namespace Helix.Domain.Entities;

/// <summary>
/// Comprehension questions an AI wrote for one YouTube video, from the video's transcript, for one CEFR level.
/// One quiz per video and level, shared by every student at that level, so the AI is asked once per video and level.
/// </summary>
public class ListeningQuiz
{
    public long Id { get; set; }

    /// <summary>YouTube 11-character video id (unique together with <see cref="CefrLevel"/>).</summary>
    public string VideoId { get; set; } = string.Empty;

    /// <summary>The level the questions were written for: A1, A2, B1, B2, C1 or C2.</summary>
    public string CefrLevel { get; set; } = "B1";

    public string Title { get; set; } = string.Empty;
    public string ChannelTitle { get; set; } = string.Empty;

    /// <summary>Long videos are only quizzed up to this point.</summary>
    public double CoveredUntilSeconds { get; set; }
    public bool CoversWholeVideo { get; set; }

    /// <summary>The checked questions, with the sentence and time each answer comes from.</summary>
    public string QuestionsJson { get; set; } = "[]";

    public DateTimeOffset CreatedAt { get; set; }
}
