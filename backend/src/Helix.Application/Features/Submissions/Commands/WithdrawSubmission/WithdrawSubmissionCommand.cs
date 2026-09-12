using Helix.Application.Features.Submissions.DTOs;
using MediatR;

namespace Helix.Application.Features.Submissions.Commands.WithdrawSubmission;

public record WithdrawSubmissionCommand(long SubmissionId, DateTimeOffset ExpectedUpdatedAt) : IRequest<SubmissionDto>;
