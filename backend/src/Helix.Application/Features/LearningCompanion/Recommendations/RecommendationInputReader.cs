using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.Recommendations;

/// <summary>
/// Gathers what the planner looks at. It only reads. At most four statements: the student's own rows (skill state, speaking mistakes,
/// latest placement result, the newest graded placement test, an open placement test and the profile, together), the skill areas, the
/// self-study bank (none while the cache holds it) and the student's answers (one UNION ALL: per knowledge point in self-study, the
/// mistake reviews' topic rows and the labelled answers of the newest graded placement test, <see cref="WeakTopicReader.AnswersAsync"/>)
/// (the caller has already checked the user; the one-time table checks are not counted). The answers serve both the weak points and the
/// topics. Round trips to the database are the slow part of this screen, so a new read has to earn its place and the native acceptance
/// run counts them.
/// </summary>
public static class RecommendationInputReader
{
    /// <summary>
    /// The one way to decide "what to do today": the Learning Hub, the proficiency profile and "Start" all call it, so they cannot
    /// disagree. Reads the planner's input (<see cref="ReadAsync"/>), then the self-study history once (<see cref="SelfStudyHistory.OverviewAsync"/>:
    /// the open sessions and the level standing of each skill, which also tells which skills hit the practice ceiling), and plans.
    /// </summary>
    public static async Task<RecommendationSnapshot> ReadSnapshotAsync(
        IApplicationDbContext db, long studentId, DateTimeOffset now, RecommendationPolicy policy, CancellationToken cancellationToken,
        SelfStudyBankCache? bankCache = null, TimeSpan? retakeCooldown = null)
    {
        var selfStudyPolicy = SelfStudyPolicy.Default;
        var input = await ReadAsync(db, studentId, now, policy, cancellationToken, bankCache, retakeCooldown);

        var ready = await db.HasSelfStudySchemaAsync(cancellationToken);
        var sessions = ready
            ? await SelfStudyHistory.OverviewAsync(db, studentId, now, selfStudyPolicy, cancellationToken)
            : SelfStudyOverview.None;

        var standings = SelfStudyPolicy.Skills.ToDictionary(
            skill => skill,
            skill =>
            {
                var measured = input.State.Of(skill).Measured;
                return SelfStudyLevels.Standing(measured?.Band, measured?.At, sessions.Practiced[skill], selfStudyPolicy);
            },
            StringComparer.Ordinal);

        var ceilingReady = standings.Where(kv => kv.Value.ReadyForPlacementRetake).Select(kv => kv.Key).ToList();
        var planned = input with { CeilingReadySkills = ceilingReady };
        return new RecommendationSnapshot(planned, ready, sessions, standings, RecommendationPlanner.Plan(planned, policy));
    }

    public static async Task<RecommendationInput> ReadAsync(
        IApplicationDbContext db, long studentId, DateTimeOffset now, RecommendationPolicy policy, CancellationToken cancellationToken,
        SelfStudyBankCache? bankCache = null, TimeSpan? retakeCooldown = null)
    {
        // Placement. Only reads: the availability handler of the placement feature also settles tests that ran out of time, which a
        // read of recommendations must never do. The wait is a pure function of the date of the last saved result.
        var algorithms = AdaptivePlacementPolicy.SupportedAlgorithms;
        var own = await db.Users.AsNoTracking()
            .Where(user => user.Id == studentId)
            .Select(user => new
            {
                Memory = db.StudentAiMemories.Where(row => row.StudentId == studentId)
                    .Select(row => new { row.SkillMasteryJson, row.LearningMemoryJson }).FirstOrDefault(),
                LatestResultAt = (from estimate in db.ResultEstimates
                        join attempt in db.AssessmentAttempts on estimate.AttemptId equals attempt.Id
                        where attempt.StudentId == studentId && estimate.IsCurrent && algorithms.Contains(estimate.MethodVersion)
                        orderby estimate.CreatedAt descending, estimate.Id descending
                        select (DateTimeOffset?)estimate.CreatedAt).FirstOrDefault(),
                // The newest graded test, whose labelled answers name topics (WeakTopicReader).
                Graded = (from estimate in db.ResultEstimates
                        join attempt in db.AssessmentAttempts on estimate.AttemptId equals attempt.Id
                        where attempt.StudentId == studentId && estimate.IsCurrent && attempt.Status == AttemptStatus.Graded &&
                              algorithms.Contains(estimate.MethodVersion)
                        orderby estimate.CreatedAt descending, estimate.Id descending
                        select new { estimate.AttemptId, estimate.CreatedAt }).FirstOrDefault(),
                OpenTest = (from snapshot in db.AttemptDeliverySnapshots
                        join attempt in db.AssessmentAttempts on snapshot.AttemptId equals attempt.Id
                        where attempt.StudentId == studentId && attempt.Status == AttemptStatus.InProgress &&
                              algorithms.Contains(snapshot.AlgorithmVersion)
                        select attempt.Id).Any(),
                TargetSkills = db.LearningProfiles.Where(profile => profile.StudentId == studentId)
                    .Select(profile => profile.TargetSkills).FirstOrDefault(),
            })
            .FirstOrDefaultAsync(cancellationToken);
        var memory = own?.Memory;
        var state = LearningStateReader.Read(memory?.SkillMasteryJson) ?? CompanionState.Empty;
        var latestAt = own?.LatestResultAt;
        var open = own?.OpenTest == true;
        var retakeAt = latestAt is { } savedAt ? AdaptivePlacementPolicy.RetakeAvailableAt(savedAt, retakeCooldown) : (DateTimeOffset?)null;
        var cooling = retakeAt > now;

        var targetIds = TargetSkillIds(own?.TargetSkills);
        var areas = (await SelfStudyBankReads.SkillAreasAsync(db, bankCache, cancellationToken))
            .Select(area => new { area.Id, area.Name }).ToList();
        var targets = areas.Where(area => targetIds.Contains(area.Id))
            .SelectMany(area => CompanionSkills.FromSkillArea(area.Name)).Select(share => share.Skill).Distinct().ToList();

        // About half a second on the shared database: kept for a minute, as the bank itself is.
        var counts = bankCache is null
            ? await SelfStudyCatalog.SetCountsBySkillAreaAsync(db, cancellationToken)
            : await bankCache.SetCountsBySkillAreaAsync(db, cancellationToken);
        // Only the skills a self-study session can be about: a listening question in the bank cannot be practised there.
        var studiable = Studiable(areas.Select(area => (area.Id, area.Name)), counts, policy.MinStudiableSets)
            .Where(SelfStudyPolicy.Skills.Contains).ToList();

        // One statement for the answers serves both the weak points and the topics.
        var graded = own?.Graded is { } latest ? new WeakTopicReader.GradedPlacement(latest.AttemptId, latest.CreatedAt) : null;
        var answers = await WeakTopicReader.AnswersAsync(db, studentId, now, graded,
            WeakTopicReader.SkillOfAreas(areas.Select(area => (area.Id, area.Name))), cancellationToken);
        var weak = SelfStudyHistory.WeakDetailsOf(answers.SelfStudy);
        var topics = WeakTopicReader.Build(AiPracticeJson.Memory(memory?.LearningMemoryJson).RecordedMistakes, answers.Results, now);

        return new RecommendationInput(state, latestAt is not null, open, cooling, targets, studiable, weak, now)
        {
            OpenMistakeCount = MistakeMastery.WrittenReviewCount(memory?.LearningMemoryJson),
            RetakeAvailableAt = cooling ? retakeAt : null,
            WeakTopics = topics,
        };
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
