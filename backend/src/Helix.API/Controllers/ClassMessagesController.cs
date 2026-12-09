using Helix.Application.Features.ClassMessages.Commands.SendClassMessage;
using Helix.Application.Features.ClassMessages.DTOs;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessageAttachmentAccessUrl;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessageInbox;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessages;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessageThreads;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessageUnreadCount;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
[Route("api/classes/{classId:long}/messages")]
public class ClassMessagesController : BaseApiController
{
    private const long RequestSizeLimitBytes = 55 * 1024 * 1024;
    private readonly IMediator _mediator;

    public ClassMessagesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet("/api/class-messages/inbox")]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    public async Task<IActionResult> GetInbox(CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetClassMessageInboxQuery(), cancellationToken));

    [HttpGet("threads")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> GetThreads(long classId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetClassMessageThreadsQuery(classId), cancellationToken));

    [HttpGet("unread-count")]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    public async Task<IActionResult> GetUnreadCount(long classId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetClassMessageUnreadCountQuery(classId), cancellationToken));

    [HttpGet]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    public async Task<IActionResult> GetMessages(
        long classId,
        [FromQuery] long? studentId,
        [FromQuery] long? sessionId,
        [FromQuery] long? beforeId = null,
        [FromQuery] int limit = 25,
        [FromQuery] string? search = null,
        [FromQuery] bool attachmentsOnly = false,
        [FromQuery] bool markAsRead = true,
        CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(
            new GetClassMessagesQuery(classId, studentId, sessionId, beforeId, limit, search, attachmentsOnly, markAsRead),
            cancellationToken));

    [HttpPost]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(RequestSizeLimitBytes)]
    public async Task<IActionResult> SendMessage(
        long classId,
        [FromForm] SendClassMessageRequest request,
        CancellationToken cancellationToken)
    {
        var uploads = new List<ClassMessageUpload>(request.Files.Count);
        try
        {
            foreach (var file in request.Files)
            {
                uploads.Add(new ClassMessageUpload(
                    file.OpenReadStream(),
                    file.FileName,
                    file.ContentType,
                    file.Length));
            }
            var command = new SendClassMessageCommand(
                classId,
                request.StudentId,
                request.SessionId,
                request.Content,
                uploads);
            return Ok(await _mediator.Send(command, cancellationToken));
        }
        finally
        {
            foreach (var upload in uploads)
            {
                await upload.Stream.DisposeAsync();
            }
        }
    }

    [HttpGet("{messageId:long}/attachments/{attachmentId:long}/access-url")]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    public async Task<IActionResult> GetAttachmentAccessUrl(
        long classId,
        long messageId,
        long attachmentId,
        CancellationToken cancellationToken,
        [FromQuery] bool download = false) =>
        Ok(new
        {
            url = await _mediator.Send(
                new GetClassMessageAttachmentAccessUrlQuery(classId, messageId, attachmentId, download),
                cancellationToken),
            expiresInMinutes = 15
        });
}

public sealed class SendClassMessageRequest
{
    public long? StudentId { get; set; }
    public long? SessionId { get; set; }
    public string? Content { get; set; }
    public List<IFormFile> Files { get; set; } = [];
}
