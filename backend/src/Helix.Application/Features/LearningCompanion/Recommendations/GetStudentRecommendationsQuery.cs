using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.Recommendations;

public sealed record GetStudentRecommendationsQuery : IRequest<StudentRecommendationsDto>;

/// <param name="Kind">Placement, Practice, Warmup or Review.</param>
/// <param name="Reason">A code the screen translates (see <see cref="RecommendationReason"/>).</param>
/// <param name="Target">Where it opens: "placement", "self-study", or for a review "mistake-review" or "self-study"
/// (<see cref="ReviewTargets"/>).</param>
/// <param name="Topic">For a review: the topic and the numbers behind it.</param>
public sealed record RecommendationDto(string Kind, string Reason, string? Skill, string? DetailTag, int Minutes, string Target,
    RecommendationTopic? Topic = null)
{
    public static RecommendationDto From(Recommendation r) =>
        new(r.Kind.ToString(), r.Reason.ToString(), r.Skill, r.DetailTag, r.Minutes,
            r.Topic?.Opens ?? (r.Kind == RecommendationKind.Placement ? "placement" : "self-study"), r.Topic);
}

/// <param name="Available">The bank has enough approved questions for this skill, or a session of it is still open.</param>
/// <param name="PracticeLevel">The level the next session of this skill would use.</param>
/// <param name="OpenSessionId">The unfinished session to continue, if there is one.</param>
/// <param name="MeasuredLevel">The skill's measured placement level when known, or null when unmeasured.</param>
/// <param name="LevelProgress">Where practice stands against the next level or placement ceiling.</param>
public sealed record SelfStudySkillDto(
    string Skill,
    bool Available,
    string PracticeLevel,
    long? OpenSessionId,
    string? MeasuredLevel = null,
    SelfStudyLevelProgressDto? LevelProgress = null);

/// <param name="Items">The main recommendation first, then at most two others. Empty when there is nothing to offer.</param>
/// <param name="SelfStudyAvailable">False when the self-study bank has too little for any skill, so no session can be offered.</param>
/// <param name="SessionsReady">False until the self-study tables exist: sessions cannot be started or listed yet.</param>
/// <param name="Skills">Grammar, Vocabulary and Reading, for the student to choose from.</param>
/// <param name="OpenMistakeCount">Recorded mistakes still to review. The review is hidden at zero.</param>
/// <param name="RetakeAvailableAt">Earliest moment a new placement test can start when a retake cooldown is running.</param>
/// <param name="AiEnabled">True when self-study AI generation is enabled on this server.</param>
public sealed record StudentRecommendationsDto(
    IReadOnlyList<RecommendationDto> Items,
    bool SelfStudyAvailable,
    bool SessionsReady,
    IReadOnlyList<SelfStudySkillDto> Skills,
    int OpenMistakeCount,
    DateTimeOffset GeneratedAt,
    DateTimeOffset? RetakeAvailableAt = null,
    bool AiEnabled = false);

/// <summary>Read only: it creates, changes and saves nothing, and does not settle or start any placement test.</summary>
public sealed class GetStudentRecommendationsQueryHandler : IRequestHandler<GetStudentRecommendationsQuery, StudentRecommendationsDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly SelfStudyBankCache? _bankCache;
    private readonly AdaptivePlacementPolicy.RuntimeCooldown? _retakeCooldown;
    private readonly SelfStudyAiPolicy? _aiPolicy;

    public GetStudentRecommendationsQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        SelfStudyBankCache? bankCache = null,
        AdaptivePlacementPolicy.RuntimeCooldown? retakeCooldown = null,
        SelfStudyAiPolicy? aiPolicy = null)
    {
        _bankCache = bankCache;
        _retakeCooldown = retakeCooldown;
        _aiPolicy = aiPolicy;
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<StudentRecommendationsDto> Handle(GetStudentRecommendationsQuery request, CancellationToken cancellationToken)
    {
        var studentId = await CurrentActorResolver.ActiveStudentIdAsync(_context, _currentUser, cancellationToken);

        var policy = RecommendationPolicy.Default;
        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        var snapshot = await RecommendationInputReader.ReadSnapshotAsync(
            _context, studentId, now, policy, cancellationToken, _bankCache, _retakeCooldown?.RetakeCooldown);
        return ToDto(snapshot, now, _aiPolicy?.Enabled == true);
    }

    /// <summary>The response for a planner snapshot: the learning snapshot builds the same one from the same read.</summary>
    internal static StudentRecommendationsDto ToDto(RecommendationSnapshot snapshot, DateTimeOffset now, bool aiEnabled)
    {
        var selfStudyPolicy = SelfStudyPolicy.Default;
        var input = snapshot.Input;
        var ready = snapshot.SessionsReady;
        var sessions = snapshot.Sessions;
        var standings = snapshot.Standings;

        var items = snapshot.Items.Select(RecommendationDto.From).ToList();

        var skills = SelfStudyPolicy.Skills.Select(skill =>
        {
            var standing = standings[skill];
            var open = sessions.OpenSessions.TryGetValue(skill, out var id) ? id : (long?)null;
            return new SelfStudySkillDto(
                skill,
                input.StudiableSkills.Contains(skill) || open is not null,
                standing.Level,
                open,
                standing.MeasuredLevel,
                SelfStudyHistory.ToProgressDto(standing, selfStudyPolicy));
        }).ToList();

        return new StudentRecommendationsDto(
            items,
            input.StudiableSkills.Count > 0,
            ready,
            skills,
            input.OpenMistakeCount,
            now,
            input.RetakeAvailableAt,
            aiEnabled);
    }
}
