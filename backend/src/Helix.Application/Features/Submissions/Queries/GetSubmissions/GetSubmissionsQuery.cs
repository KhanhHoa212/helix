using Helix.Application.Common.Responses;
using Helix.Application.Features.Submissions.DTOs;
using MediatR;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissions;

public record GetSubmissionsQuery(
    long AssignmentId,
    int PageNumber = 1,
    int PageSize = 20) : IRequest<PagedResponse<SubmissionDto>>;
