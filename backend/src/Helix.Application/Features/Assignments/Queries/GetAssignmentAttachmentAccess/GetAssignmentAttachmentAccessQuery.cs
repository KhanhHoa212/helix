using MediatR;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentAttachmentAccess;

public record GetAssignmentAttachmentAccessQuery(long AssignmentId, long AttachmentId, bool Download = false) : IRequest<string>;
