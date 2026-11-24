using MediatR;

namespace Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

/// <param name="LearningGoals">Free text, one goal per line; empty clears it.</param>
/// <param name="TargetSkills">JSON array of skill area ids (older clients may send names); empty or missing means none.</param>
public record UpdateProfileCommand(string? LearningGoals, string? TargetSkills) : IRequest<UpdateProfileResponse>;

public record UpdateProfileResponse(long ProfileId);
