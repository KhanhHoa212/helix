using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.Recommendations;

/// <summary>
/// Gathers what the planner looks at. It only reads. At most six statements: the skill state, the latest placement result, an open
/// placement test, the profile, the skill areas and the self-study bank (the caller has already read the user). Round trips to the
/// database are the slow part of this screen, so a new read has to earn its place and the native acceptance run counts them.
/// </summary>
public static class RecommendationInputReader
{
    public static async Task<RecommendationInput> ReadAsync(
        IApplicationDbContext db, long studentId, DateTimeOffset now, RecommendationPolicy policy, CancellationToken cancellationToken)
    {
        var skillMastery = await db.StudentAiMemories.AsNoTracking()
            .Where(memory => memory.StudentId == studentId).Select(memory => memory.SkillMasteryJson)
            .FirstOrDefaultAsync(cancellationToken);
        var state = LearningStateReader.Read(skillMastery) ?? CompanionState.Empty;

        // Placement. Only reads: the availability handler of the placement feature also settles tests that ran out of time, which a
        // read of recommendations must never do. The wait is a pure function of the date of the last saved result.
        var latest = await AdaptivePlacementViews.LatestResultAsync(db, studentId, cancellationToken);
        var open = await (from snapshot in db.AttemptDeliverySnapshots.AsNoTracking()
                join attempt in db.AssessmentAttempts.AsNoTracking() on snapshot.AttemptId equals attempt.Id
                where attempt.StudentId == studentId && attempt.Status == AttemptStatus.InProgress &&
                      AdaptivePlacementPolicy.SupportedAlgorithms.Contains(snapshot.AlgorithmVersion)
                select attempt.Id)
            .AnyAsync(cancellationToken);
        var cooling = latest is not null && AdaptivePlacementPolicy.RetakeAvailableAt(latest.SavedAt) > now;

        var targetIds = TargetSkillIds(await db.LearningProfiles.AsNoTracking()
            .Where(profile => profile.StudentId == studentId).Select(profile => profile.TargetSkills)
            .FirstOrDefaultAsync(cancellationToken));
        var areas = await db.SkillAreas.AsNoTracking().Select(area => new { area.Id, area.Name }).ToListAsync(cancellationToken);
        var targets = areas.Where(area => targetIds.Contains(area.Id))
            .SelectMany(area => CompanionSkills.FromSkillArea(area.Name)).Select(share => share.Skill).Distinct().ToList();

        var counts = await SelfStudyCatalog.SetCountsBySkillAreaAsync(db, cancellationToken);
        var studiable = Studiable(areas.Select(area => (area.Id, area.Name)), counts, policy.MinStudiableSets);

        return new RecommendationInput(state, latest is not null, open, cooling, targets, studiable, [], now);
    }

    /// <summary>
    /// The profile keeps the chosen skill areas as a JSON array of their ids (older rows may hold names or quoted ids). Anything that is
    /// not an array, or not readable, is no goals at all.
    /// </summary>
    public static HashSet<int> TargetSkillIds(string? targetSkillsJson)
    {
        var ids = new HashSet<int>();
        if (string.IsNullOrWhiteSpace(targetSkillsJson)) return ids;
        try
        {
            using var document = JsonDocument.Parse(targetSkillsJson);
            if (document.RootElement.ValueKind != JsonValueKind.Array) return ids;
            foreach (var element in document.RootElement.EnumerateArray())
            {
                if (element.ValueKind == JsonValueKind.Number && element.TryGetInt32(out var number)) ids.Add(number);
                else if (element.ValueKind == JsonValueKind.String && int.TryParse(element.GetString(), out var text)) ids.Add(text);
            }
        }
        catch (JsonException)
        {
            ids.Clear();
        }
        return ids;
    }

    /// <summary>
    /// The companion skills with enough usable sets. A combined area ("Grammar and Vocabulary") counts for both of its skills.
    /// </summary>
    public static List<string> Studiable(IEnumerable<(int Id, string Name)> areas, IReadOnlyDictionary<int, int> setsByArea, int minimumSets) =>
        areas.Where(area => setsByArea.GetValueOrDefault(area.Id) >= minimumSets)
            .SelectMany(area => CompanionSkills.FromSkillArea(area.Name)).Select(share => share.Skill).Distinct().ToList();
}
