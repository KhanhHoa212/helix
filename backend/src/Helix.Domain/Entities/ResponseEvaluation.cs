using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ResponseEvaluation : BaseEntity
{
    public long ResponseId { get; set; }
    public int RevisionNumber { get; set; } = 1;
    public long? SupersedesId { get; set; }
    public string GradingPolicyVersion { get; set; } = "";
    public string EvaluatorKind { get; set; } = "System";
    public string State { get; set; } = "Provisional";
    public decimal? EarnedPoints { get; set; }
    public decimal MaxPoints { get; set; }
    public string FeedbackJson { get; set; } = "{}";
    public long? EvaluatedBy { get; set; }
    public bool IsCurrent { get; set; } = true;
    /// <summary>Lets an answer and its grade be saved in one round trip; null when only the id is known.</summary>
    public virtual DeliveryResponse? Response { get; set; }
}
