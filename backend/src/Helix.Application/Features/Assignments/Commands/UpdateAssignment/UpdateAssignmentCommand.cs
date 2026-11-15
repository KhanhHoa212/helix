using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Commands.UpdateAssignment;

public record UpdateAssignmentCommand(
    long AssignmentId,
    string Title,
    string? Instructions,
    int SkillAreaId,
    DateTimeOffset Deadline,
    decimal MaxScore,
    bool AllowLateSubmission,
    decimal LatePenaltyPercent,
    bool AllowResubmission,
    short MaxResubmissionCount,
    short MaxSubmissionFiles,
    DateTimeOffset ExpectedUpdatedAt,
    long? SessionId = null,
    bool ClearSession = false,
    bool ShowScoreImmediately = true,
    bool ShowFeedbackImmediately = true) : IRequest<AssignmentDto>;
