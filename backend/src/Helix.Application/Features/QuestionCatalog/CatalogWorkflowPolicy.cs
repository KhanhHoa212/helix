using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.QuestionCatalog;

public static partial class CatalogWorkflowPolicy
{
    public const string SharedScope = "CoordinatorShared";
    public const string FingerprintVersion = "catalog-duplicate-v1";

    public static void RequireCoordinator(AuthenticatedActor actor)
    {
        if (actor.Role != UserRole.Coordinator || actor.Status != UserStatus.Active)
            throw new ForbiddenAccessException("An active Coordinator is required to manage the shared question catalogs.");
    }

    public static bool IsSelectable(QuestionContentVersion version) =>
        version.DeletedAt is null && version.ReviewStatus == "Approved" &&
        version.EligibilityStatus == "Eligible" && version.IsCurrentForSelection;

    public static string ApprovalEligibility(string reviewStatus) =>
        reviewStatus == "Approved" ? "Eligible" : "Unvalidated";

    public static Question CreateCarrier(long bankId, BankType bankType, int skillId, QuestionType type, long actorId) => new()
    {
        BankId=bankId, SkillAreaId=skillId, Level=CourseLevel.Beginner, Type=type,
        Content="Versioned catalog content", CreatedBy=actorId, IsActive=false,
        Visibility=bankType == BankType.Placement ? QuestionVisibility.PlacementOnly : QuestionVisibility.Private,
        AllowPracticeReuse=false
    };

    public static string Normalize(string? text) =>
        WhiteSpace().Replace((text ?? "").Normalize(NormalizationForm.FormC).Trim(), " ").ToLowerInvariant();

    // Cross-bank duplicates must not disappear when an author changes IDs, answer order,
    // classification or even the answer key. Sealed content hashes serve a different purpose.
    public static string Fingerprint(string prompt, IEnumerable<string> options, string? stimulusContent = null)
    {
        var canonical = JsonSerializer.Serialize(new
        {
            version = FingerprintVersion,
            prompt = Normalize(prompt),
            options = options.Select(Normalize).Order(StringComparer.Ordinal).ToArray(),
            stimulus = Normalize(stimulusContent)
        });
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }

    public static string SkillCode(string name) => name.Trim() switch
    {
        "Grammar" => "Grammar",
        "Vocabulary" => "Vocabulary",
        "Reading" => "Reading",
        "Listening" => "Listening",
        _ => throw new ValidationException("Skill", "Choose Grammar, Vocabulary, Reading or Listening.")
    };

    public static void RequireEditable(QuestionContentVersion version)
    {
        if (version.DeletedAt is not null)
            throw new NotFoundException("Question version", version.Id);
        if (version.ReviewStatus != "Draft" || version.SealedAt is not null)
            throw new ConflictException("Create a new draft version to edit approved content.", "CATALOG_VERSION_SEALED");
    }

    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant)]
    private static partial Regex WhiteSpace();
}
