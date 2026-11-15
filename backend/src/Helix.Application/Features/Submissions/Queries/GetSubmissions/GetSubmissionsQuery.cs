using Helix.Application.Common.Responses;
using Helix.Application.Features.Submissions.DTOs;
using MediatR;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissions;

public record GetSubmissionsQuery(
    long AssignmentId,
    int PageNumber = 1,
    int PageSize = 20,
    SubmissionStatus? Status = null,
    string? Search = null,
    bool LatestOnly = false) : IRequest<PagedResponse<SubmissionDto>>;
