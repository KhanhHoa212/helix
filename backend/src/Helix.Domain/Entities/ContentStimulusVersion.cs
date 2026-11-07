using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ContentStimulusVersion : BaseEntity
{
    public long StimulusId { get; set; }
    public string Title { get; set; } = "";
    public string ContentFormat { get; set; } = "PlainText";
    public int BodySchemaVersion { get; set; } = 1;
    public DateTimeOffset? SealedAt { get; set; }
    public virtual ContentStimulus Stimulus { get; set; } = null!;
    public string StimulusKey { get; set; } = "";
    public int VersionNumber { get; set; } = 1;
    public string Kind { get; set; } = "Reading";
    public string? Text { get; set; }
    public string? AudioStorageKey { get; set; }
    public string? Transcript { get; set; }
    public int? DurationMilliseconds { get; set; }
    public long? SourceSegmentId { get; set; }
    public string ContentHash { get; set; } = "";
}
