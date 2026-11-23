using Helix.Application.Features.StudentImports.Commands.CancelImportBatch;
using Helix.Application.Features.StudentImports.Commands.ReviewImportBatch;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Application.Features.StudentImports.Queries.GenerateStudentImportTemplate;
using Helix.Application.Features.StudentImports.Queries.GetImportBatchDetail;
using Helix.Application.Features.StudentImports.Queries.GetImportBatches;
using Helix.Application.Features.StudentImports.Queries.GetRejectedRowsWorkbook;
using Helix.Application.Features.StudentImports.Queries.ValidateStudentImport;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

[Route("api/student-imports")]
[Authorize(Policy = Policies.StudentImportsRead)]
public class StudentImportsController : BaseApiController
{
    private readonly ISender _sender;

    public StudentImportsController(ISender sender)
    {
        _sender = sender;
    }

    [HttpGet("template")]
    [EnableRateLimiting(RateLimitingPolicies.ImportFile)]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> DownloadTemplate(CancellationToken cancellationToken, [FromQuery] string? language = null)
    {
        var result = await _sender.Send(new GenerateStudentImportTemplateQuery(language), cancellationToken);
        return File(result.FileBytes, result.ContentType, result.FileName);
    }

    [HttpPost("validate")]
    [EnableRateLimiting(RateLimitingPolicies.ImportFile)]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> ValidateFile([FromForm] ValidateStudentImportFileRequest? request, CancellationToken cancellationToken)
    {
        var file = request?.File;
        if (file is null || file.Length == 0)
            throw new Helix.Application.Common.Exceptions.ValidationException("file", "Upload an Excel file containing student rows.", "IMPORT_FILE_EMPTY");
        if (file.Length > 5 * 1024 * 1024)
            throw new Helix.Application.Common.Exceptions.ValidationException("file", "The file must not exceed 5 MB.", "IMPORT_FILE_SIZE");
        if (!string.Equals(System.IO.Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            throw new Helix.Application.Common.Exceptions.ValidationException("file", "Only .xlsx files are supported. Download the provided template.", "IMPORT_FILE_INVALID");

        await using var stream = file.OpenReadStream();
        return Ok(await _sender.Send(new ValidateStudentImportQuery(stream, request?.ClassId), cancellationToken));
    }

    [HttpPost("submit")]
    [EnableRateLimiting(RateLimitingPolicies.ImportWrite)]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> Submit([FromBody] SubmitImportBatchCommand command, CancellationToken cancellationToken)
        => Ok(await _sender.Send(command, cancellationToken));

    [HttpGet]
    public async Task<IActionResult> GetBatches(
        [FromQuery] ImportBatchStatus? status,
        [FromQuery] string? searchTerm,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
        => Ok(await _sender.Send(new GetImportBatchesQuery(status, searchTerm, pageNumber, pageSize), cancellationToken));

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetDetail(long id, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new GetImportBatchDetailQuery(id), cancellationToken));

    [HttpGet("{id:long}/rejected-rows")]
    [EnableRateLimiting(RateLimitingPolicies.ImportFile)]
    public async Task<IActionResult> DownloadRejectedRows(long id, CancellationToken cancellationToken, [FromQuery] string? language = null)
    {
        var result = await _sender.Send(new GetRejectedRowsWorkbookQuery(id, language), cancellationToken);
        return File(result.FileBytes, result.ContentType, result.FileName);
    }

    [HttpPost("{id:long}/review")]
    [EnableRateLimiting(RateLimitingPolicies.ImportWrite)]
    [Authorize(Policy = Policies.CoordinatorOrAbove)]
    public async Task<IActionResult> Review(long id, [FromBody] ReviewStudentImportRequest request, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new ReviewImportBatchCommand(id, request.ExpectedUpdatedAt, request.RowDecisions, request.DefaultRejectionReason), cancellationToken));

    [HttpPost("{id:long}/cancel")]
    [EnableRateLimiting(RateLimitingPolicies.ImportWrite)]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> Cancel(long id, [FromBody] CancelStudentImportRequest request, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new CancelImportBatchCommand(id, request.ExpectedUpdatedAt), cancellationToken));
}

public class ValidateStudentImportFileRequest
{
    public IFormFile? File { get; set; }
    public long? ClassId { get; set; }
}

public record ReviewStudentImportRequest(
    DateTimeOffset ExpectedUpdatedAt,
    // JSON field "rowDecisions": must match the frontend ReviewImportBatchInput and the command.
    IReadOnlyList<ReviewImportBatchRowDecision> RowDecisions,
    string? DefaultRejectionReason = null);

public record CancelStudentImportRequest(DateTimeOffset ExpectedUpdatedAt);
