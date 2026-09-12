using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentAttachments;

public record GetAssignmentAttachmentsQuery(long AssignmentId) : IRequest<IReadOnlyCollection<AssignmentAttachmentDto>>;
