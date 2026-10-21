using Helix.Application.Features.Notifications.Commands.MarkAllNotificationsAsRead;
using Helix.Application.Features.Notifications.Commands.MarkNotificationAsRead;
using Helix.Application.Features.Notifications.Queries.GetNotifications;
using Helix.Application.Features.Notifications.Queries.GetUnreadNotificationCount;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class NotificationsController : BaseApiController
{
    private readonly IMediator _mediator;

    public NotificationsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet]
    public async Task<IActionResult> GetNotifications(
        [FromQuery] string? category,
        [FromQuery] bool? isRead,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(
            new GetNotificationsQuery(category, isRead, pageNumber, pageSize),
            cancellationToken);
        return Ok(result);
    }

    [HttpGet("unread-count")]
    public async Task<IActionResult> GetUnreadCount(CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(new GetUnreadNotificationCountQuery(), cancellationToken);
        return Ok(result);
    }

    [HttpPut("{id:long}/read")]
    public async Task<IActionResult> MarkAsRead(long id, CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(new MarkNotificationAsReadCommand(id), cancellationToken);
        return Ok(new { success = result });
    }

    [HttpPost("mark-all-read")]
    public async Task<IActionResult> MarkAllAsRead(CancellationToken cancellationToken = default)
    {
        var count = await _mediator.Send(new MarkAllNotificationsAsReadCommand(), cancellationToken);
        return Ok(new { markedCount = count });
    }
}
