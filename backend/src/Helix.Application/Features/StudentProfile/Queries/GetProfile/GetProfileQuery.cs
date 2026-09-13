using MediatR;

namespace Helix.Application.Features.StudentProfile.Queries.GetProfile;

public record GetProfileQuery() : IRequest<LearningProfileDto>;

public record LearningProfileDto(
    long Id,
    long StudentId,
    string PreferredSchedule,
    string? LearningGoals,
    string? SelfAssessedLevel,
    string? TargetSkills,
    string? DeviceAvailability,
    bool IsCompleted
);
