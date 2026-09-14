using MediatR;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignmentAttachment;

public record DeleteAssignmentAttachmentCommand(long AssignmentId, long AttachmentId) : IRequest;
