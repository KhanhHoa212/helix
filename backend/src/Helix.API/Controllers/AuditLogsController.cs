using Helix.Application.Features.Audit.Commands.CreateAuditArchiveDownloadLink;
using Helix.Application.Features.Audit.Queries.ExportAuditLogs;
using Helix.Application.Features.Audit.Queries.GetAuditLogArchives;
using Helix.Application.Features.Audit.Queries.GetAuditLogs;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// Append-only security audit trail (Module 7). Read-only: rows are written
/// automatically by AuditBehavior, never by this controller (BR-42). Months older than
/// the hot window live in R2 archives (<c>AuditLogArchiveWorker</c>); this controller only
/// lists them and hands out short-lived download links.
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
        [FromQuery] bool excludeSignIns = false,
        CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(
            new GetAuditLogsQuery(actorUserId, action, entityType, from, to, pageNumber, pageSize, searchTerm, excludeSignIns),
            cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Downloads the filtered audit trail as a CSV/XLSX compliance report (BR-42:
    /// read-only source, AdminOnly). Guarded for production: per-format row caps
    /// (CSV 20k / XLSX 10k) and at most two concurrent generations — oversized
    /// or busy exports fail fast with 400 so the admin narrows filters.
    /// </summary>
    [HttpGet("export")]
    [Produces("text/csv; charset=utf-8", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")]
    public async Task<IActionResult> ExportAuditLogs(
        [FromQuery] long? actorUserId,
        [FromQuery] string? action,
        [FromQuery] string? entityType,
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        [FromQuery] string? searchTerm = null,
        [FromQuery] ExportFormat format = ExportFormat.Csv,
        [FromQuery] bool excludeSignIns = false,
        CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(
            new ExportAuditLogsQuery(actorUserId, action, entityType, from, to, searchTerm, format, excludeSignIns),
            cancellationToken);

        return File(result.Content, result.ContentType, result.FileName);
    }

    /// <summary>Lists archived audit-log months (newest first). Storage keys are never returned.</summary>
    [HttpGet("archives")]
    public async Task<IActionResult> GetArchives(
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(new GetAuditLogArchivesQuery(pageNumber, pageSize), cancellationToken);
        return Ok(result);
    }

    /// <summary>Returns a short-lived download link for a completed archive month and records the download.</summary>
    [HttpGet("archives/{id:long}/download")]
    public async Task<IActionResult> DownloadArchive(long id, CancellationToken cancellationToken = default)
    {
        var url = await _mediator.Send(new CreateAuditArchiveDownloadLinkCommand(id), cancellationToken);
        return Ok(new { url });
    }
}
