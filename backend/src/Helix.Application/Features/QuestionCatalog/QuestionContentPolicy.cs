using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.QuestionCatalog;

public static class QuestionContentPolicy
{
    public static bool CanUseForPractice(BankType bank, string familyPurpose, string review, string eligibility) =>
        bank == BankType.Practice && familyPurpose == "None" && review == "Approved" && eligibility == "Eligible";

    public static bool CanUseForPlacement(BankType bank, string familyPurpose, string review, string eligibility, bool pilot = false) =>
        bank == BankType.Placement && familyPurpose == "Placement" && review == "Approved" && (eligibility == "Eligible" || pilot && eligibility == "Pilot");

    public static IReadOnlyList<string> PublicationErrors(QuestionContentVersion version, int primaryObjectives, int topics)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(version.Prompt)) errors.Add("Provide a question prompt.");
        if (version.SkillAreaId <= 0) errors.Add("Choose a skill area.");
        if (version.MaxPoints <= 0) errors.Add("Points must be positive.");
        if (version.TargetCefr is not ("PreA1" or "A1" or "A2" or "B1" or "B2" or "C1" or "C2")) errors.Add("Review the target CEFR level.");
        if (primaryObjectives != 1) errors.Add("Choose exactly one primary learning objective.");
        if (topics < 1) errors.Add("Choose a content topic.");
        if (version.Type is not ("SingleChoice" or "MultipleChoice")) errors.Add("This catalog release supports objective choice questions only.");
        var options = version.Options.ToList();
        if (options.Count is < 2 or > 8 || options.Any(o => string.IsNullOrWhiteSpace(o.OptionKey) || string.IsNullOrWhiteSpace(o.Content))) errors.Add("Provide two to eight nonempty answer options.");
        if (options.Select(o => o.OptionKey).Distinct(StringComparer.Ordinal).Count() != options.Count || options.Select(o => o.DisplayOrder).Distinct().Count() != options.Count) errors.Add("Option keys and positions must be unique.");
        if (version.Type == "SingleChoice" && options.Count(o => o.IsCorrect) != 1 || version.Type == "MultipleChoice" && !options.Any(o => o.IsCorrect)) errors.Add("Check the answer key.");
        try
        {
            using var doc = JsonDocument.Parse(version.ExplanationJson);
            var hasExplanation = doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.EnumerateObject().Any(p => p.Value.ValueKind == JsonValueKind.String
                    && !string.IsNullOrWhiteSpace(p.Value.GetString()));
            if (!hasExplanation) errors.Add("Provide a reviewed explanation.");
        }
        catch (JsonException)
        {
            errors.Add("The explanation must be valid JSON.");
        }
        if (version.OriginKind is "AI" or "Import" && version.ContentJobId is null) errors.Add("Keep the generation/import job as provenance.");
        return errors;
    }

    /// <summary>Draft preview fingerprint only. Review uses ContentHash returned by the database after sealing.</summary>
    public static string DraftFingerprint(QuestionContentVersion version) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
    {
        version.BankId,
        version.FamilyId,
        version.SkillAreaId,
        version.Type,
        version.Prompt,
        version.Instructions,
        version.TargetCefr,
        version.PayloadSchemaVersion,
        version.PayloadJson,
        version.GradingPolicyVersion,
        version.MaxPoints,
        version.ExplanationJson,
        version.StimulusVersionId,
        version.SourceSegmentId,
        Options = version.Options.OrderBy(o => o.DisplayOrder).Select(o => new { o.OptionKey, o.Content, o.IsCorrect, o.DisplayOrder }),
        Objectives = version.Objectives.OrderBy(o => o.ObjectiveId).Select(o => new { o.ObjectiveId, o.IsPrimary })
    }))));
}
