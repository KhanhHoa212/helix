using MediatR;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionFileAccessUrl;

public record GetSubmissionFileAccessUrlQuery(long SubmissionId, long FileId) : IRequest<string>;
