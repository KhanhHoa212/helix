using MediatR;

namespace Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

public record UpdateProfileCommand(
    string PreferredSchedule,
    string? LearningGoals,
    string? SelfAssessedLevel,
    string? TargetSkills,
    string? DeviceAvailability
) : IRequest<UpdateProfileResponse>;

public record UpdateProfileResponse(long ProfileId, bool IsCompleted);
