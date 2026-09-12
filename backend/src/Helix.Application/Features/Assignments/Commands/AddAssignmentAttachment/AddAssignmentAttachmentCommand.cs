using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Commands.AddAssignmentAttachment;

public record AddAssignmentAttachmentCommand(
    long AssignmentId,
    string FileName,
    string ContentType,
    long FileSize,
    Stream FileStream) : IRequest<AssignmentAttachmentDto>;
