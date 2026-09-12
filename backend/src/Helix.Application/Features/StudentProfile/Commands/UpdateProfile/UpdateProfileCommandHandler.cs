using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

public class UpdateProfileCommandHandler : IRequestHandler<UpdateProfileCommand, UpdateProfileResponse>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUserService;

    public UpdateProfileCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUserService)
    {
        _context = context;
        _currentUserService = currentUserService;
    }

    public async Task<UpdateProfileResponse> Handle(UpdateProfileCommand request, CancellationToken cancellationToken)
    {
        if (!long.TryParse(_currentUserService.UserId, out long studentId))
        {
            throw new UnauthorizedAccessException("Invalid user id.");
        }

        var profile = await _context.LearningProfiles
            .FirstOrDefaultAsync(x => x.StudentId == studentId, cancellationToken);

        if (profile == null)
        {
            profile = new LearningProfile
            {
                StudentId = studentId
            };
            _context.LearningProfiles.Add(profile);
        }

        profile.PreferredSchedule = request.PreferredSchedule;
        profile.LearningGoals = request.LearningGoals;
        profile.SelfAssessedLevel = request.SelfAssessedLevel;

        // Determine if completed (for MVP, let's say all 3 fields are needed to be considered completed)
        profile.IsCompleted = !string.IsNullOrWhiteSpace(profile.PreferredSchedule) && 
                              profile.PreferredSchedule != "{}" &&
                              !string.IsNullOrWhiteSpace(profile.LearningGoals) &&
                              !string.IsNullOrWhiteSpace(profile.SelfAssessedLevel);

        await _context.SaveChangesAsync(cancellationToken);

        return new UpdateProfileResponse(profile.Id, profile.IsCompleted);
    }
}
