using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.Recommendations;

public sealed record GetStudentRecommendationsQuery : IRequest<StudentRecommendationsDto>;

/// <param name="Kind">Placement, Practice or Warmup.</param>
/// <param name="Reason">A code the screen translates (see <see cref="RecommendationReason"/>).</param>
/// <param name="Target">Where it opens: "placement" or "self-study".</param>
public sealed record RecommendationDto(string Kind, string Reason, string? Skill, string? DetailTag, int Minutes, string Target);

/// <param name="Items">The main recommendation first, then at most two others. Empty when there is nothing to offer.</param>
/// <param name="SelfStudyAvailable">False when the self-study bank has too little for any skill, so no session can be offered.</param>
public sealed record StudentRecommendationsDto(IReadOnlyList<RecommendationDto> Items, bool SelfStudyAvailable, DateTimeOffset GeneratedAt);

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
        return new StudentRecommendationsDto(items, input.StudiableSkills.Count > 0, now);
    }
}
