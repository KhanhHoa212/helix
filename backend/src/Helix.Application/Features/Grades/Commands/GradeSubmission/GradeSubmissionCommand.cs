using Helix.Application.Features.Grades.DTOs;
using MediatR;

namespace Helix.Application.Features.Grades.Commands.GradeSubmission;

public record GradeSubmissionCommand(
    long SubmissionId,
    decimal Score,
    string Feedback,
    string? ChangeReason,
    DateTimeOffset ExpectedSubmissionUpdatedAt) : IRequest<GradeDto>;
