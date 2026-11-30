using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.Recommendations;

public sealed record GetStudentRecommendationsQuery : IRequest<StudentRecommendationsDto>;

/// <param name="Kind">Placement, Practice or Warmup.</param>
/// <param name="Reason">A code the screen translates (see <see cref="RecommendationReason"/>).</param>
/// <param name="Target">Where it opens: "placement" or "self-study".</param>
public sealed record RecommendationDto(string Kind, string Reason, string? Skill, string? DetailTag, int Minutes, string Target);

/// <param name="Available">The bank has enough approved questions for this skill, or a session of it is still open.</param>
/// <param name="PracticeLevel">The level the next session of this skill would use.</param>
/// <param name="OpenSessionId">The unfinished session to continue, if there is one.</param>
public sealed record SelfStudySkillDto(string Skill, bool Available, string PracticeLevel, long? OpenSessionId);

/// <param name="Items">The main recommendation first, then at most two others. Empty when there is nothing to offer.</param>
/// <param name="SelfStudyAvailable">False when the self-study bank has too little for any skill, so no session can be offered.</param>
/// <param name="SessionsReady">False until the self-study tables exist: sessions cannot be started or listed yet.</param>
/// <param name="Skills">Grammar, Vocabulary and Reading, for the student to choose from.</param>
/// <param name="OpenMistakeCount">Recorded mistakes still to review. The review is hidden at zero.</param>
public sealed record StudentRecommendationsDto(
    IReadOnlyList<RecommendationDto> Items,
    bool SelfStudyAvailable,
    bool SessionsReady,
    IReadOnlyList<SelfStudySkillDto> Skills,
    int OpenMistakeCount,
    DateTimeOffset GeneratedAt);

/// <summary>Read only: it creates, changes and saves nothing, and does not settle or start any placement test.</summary>
public sealed class GetStudentRecommendationsQueryHandler : IRequestHandler<GetStudentRecommendationsQuery, StudentRecommendationsDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetStudentRecommendationsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<StudentRecommendationsDto> Handle(GetStudentRecommendationsQuery request, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var student = await _context.Users.AsNoTracking()
            .Where(user => user.Id == studentId).Select(user => new { user.Role, user.Status })
            .FirstOrDefaultAsync(cancellationToken) ?? throw new NotFoundException("Student account not found.");
        if (student.Role != UserRole.Student || student.Status != UserStatus.Active) throw new ForbiddenAccessException();

        var policy = RecommendationPolicy.Default;
        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        var input = await RecommendationInputReader.ReadAsync(_context, studentId, now, policy, cancellationToken);

        var items = RecommendationPlanner.Plan(input, policy)
            .Select(r => new RecommendationDto(r.Kind.ToString(), r.Reason.ToString(), r.Skill, r.DetailTag, r.Minutes,
                r.Kind == RecommendationKind.Placement ? "placement" : "self-study"))
            .ToList();
        var ready = await _context.HasSelfStudySchemaAsync(cancellationToken);
        var sessions = ready
            ? await SelfStudyHistory.OverviewAsync(_context, studentId, now, SelfStudyPolicy.Default, cancellationToken)
            : SelfStudyOverview.None;
        var skills = SelfStudyPolicy.Skills.Select(skill =>
        {
            var measured = input.State.Of(skill).Measured;
            var open = sessions.OpenSessions.TryGetValue(skill, out var id) ? id : (long?)null;
            return new SelfStudySkillDto(skill, input.StudiableSkills.Contains(skill) || open is not null,
                SelfStudyLevels.Practice(measured?.Band, measured?.At, sessions.Practiced[skill]), open);
        }).ToList();

        return new StudentRecommendationsDto(items, input.StudiableSkills.Count > 0, ready, skills, input.OpenMistakeCount, now);
    }
}
