namespace Helix.Domain.Entities;

public class AiPracticeSession
{
    public long Id { get; set; }
    public long StudentId { get; set; }
    public User Student { get; set; } = null!;

    public string ScenarioId { get; set; } = string.Empty;
    public string ScenarioTitle { get; set; } = string.Empty;
    public string AiRole { get; set; } = string.Empty;
    public string CefrLevel { get; set; } = "A2";
    public string TargetSkillName { get; set; } = "Speaking & Listening";
    public string Status { get; set; } = "Active"; // "Active" | "Completed" | "Abandoned"
    public DateTimeOffset? CompletedAt { get; set; }
    public int? OverallScore { get; set; }
    public string? SummaryFeedbackJson { get; set; }

    /// <summary>Mission goals of the call (JSON list of {text, completed, completedAtTurn}); null for free chat.</summary>
    public string? ObjectivesJson { get; set; }

    /// <summary>Learner turns before the call wraps up. 0 = no limit (sessions created before missions).</summary>
    public int MaxUserTurns { get; set; }

    /// <summary>The learner chose "Keep talking" once; goals no longer end the call, only the turn limit.</summary>
    public bool IsExtended { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public ICollection<AiPracticeTurn> Turns { get; set; } = new List<AiPracticeTurn>();
}

public class AiPracticeTurn
{
    public long Id { get; set; }
    public long SessionId { get; set; }
    public AiPracticeSession Session { get; set; } = null!;

    public string Role { get; set; } = "assistant"; // "assistant" | "user"
    public string Content { get; set; } = string.Empty;
    public string? AudioStorageKey { get; set; }    // Key lưu trên Cloudflare R2
    public string? FeedbackJson { get; set; }       // Điểm phát âm, ngữ pháp, câu sửa mẫu
    public string? SuggestedRepliesJson { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
