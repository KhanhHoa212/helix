using Helix.Application.Features.Audit.Queries.GetAuditLogs;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// Append-only security audit trail (Module 7). Read-only: rows are written
/// automatically by AuditBehavior, never by this controller (BR-42).
/// </summary>
[Authorize(Policy = Policies.AdminOnly)]
public class AuditLogsController : BaseApiController
{
    private readonly IMediator _mediator;

    public AuditLogsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] long? actorUserId,
        [FromQuery] string? action,
        [FromQuery] string? entityType,
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? searchTerm = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(
            new GetAuditLogsQuery(actorUserId, action, entityType, from, to, pageNumber, pageSize, searchTerm),
            cancellationToken);

        return Ok(result);
    }
}
