using Helix.Application.Features.Submissions.DTOs;
using MediatR;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionById;

public record GetSubmissionByIdQuery(long SubmissionId) : IRequest<SubmissionDto>;
