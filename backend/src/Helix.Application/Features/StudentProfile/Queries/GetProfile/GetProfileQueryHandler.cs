using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentProfile.Queries.GetProfile;

public class GetProfileQueryHandler : IRequestHandler<GetProfileQuery, LearningProfileDto?>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUserService;

    public GetProfileQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUserService)
    {
        _context = context;
        _currentUserService = currentUserService;
    }

    public async Task<LearningProfileDto?> Handle(GetProfileQuery request, CancellationToken cancellationToken)
    {
        if (!long.TryParse(_currentUserService.UserId, out long studentId))
        {
            throw new UnauthorizedAccessException("Invalid user id.");
        }

        var profile = await _context.LearningProfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.StudentId == studentId, cancellationToken);

        if (profile == null)
        {
            return null;
        }

        return new LearningProfileDto(
            profile.Id,
            profile.StudentId,
            profile.PreferredSchedule,
            profile.LearningGoals,
            profile.SelfAssessedLevel,
            profile.TargetSkills,
            profile.DeviceAvailability,
            profile.IsCompleted
        );
    }
}
