using MediatR;

namespace Helix.Application.Features.StudentProfile.Queries.GetProfile;

public record GetProfileQuery() : IRequest<LearningProfileDto>;

public record LearningProfileDto(long Id, long StudentId, string? LearningGoals, string? TargetSkills);
