using Helix.Application.Features.Enrollments.Commands.EnrollBatchStudents;
using Helix.Application.Features.Enrollments.Queries.GetBatchEnrollmentPreview;
using Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;
using Helix.Application.Features.StudentImports.Commands.CancelImportBatch;
using Helix.Application.Features.StudentImports.Commands.RejectImportBatch;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;
using Helix.Application.Features.StudentImports.Queries.GenerateStudentImportTemplate;
using Helix.Application.Features.StudentImports.Queries.GetImportBatchDetail;
using Helix.Application.Features.StudentImports.Queries.GetImportBatches;
using Helix.Application.Features.StudentImports.Queries.ValidateStudentImport;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;

namespace Helix.API.Controllers;

public record ApproveStudentImportRequest(DateTimeOffset ExpectedUpdatedAt, bool UpdateExistingProfiles = false);
public record RejectStudentImportRequest(DateTimeOffset ExpectedUpdatedAt, string RejectionReason);
public record CancelStudentImportRequest(DateTimeOffset ExpectedUpdatedAt);
public record EnrollBatchStudentsRequest(long ClassId, IReadOnlyList<long>? StudentUserIds = null, string? ExpectedPreviewVersion = null);

[Route("api/student-imports")]
[Authorize(Policy = Policies.StudentImportsRead)]
public class StudentImportsController : BaseApiController
{
    private readonly ISender _sender;

    public StudentImportsController(ISender sender) => _sender = sender;

    [HttpGet("template")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> DownloadTemplate(CancellationToken cancellationToken, [FromQuery] string? language = null)
    {
        var result = await _sender.Send(new GenerateStudentImportTemplateQuery(language), cancellationToken);
        return File(result.FileBytes, result.ContentType, result.FileName);
    }

    [HttpPost("validate")]
    [Consumes("multipart/form-data")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    [RequestSizeLimit(6 * 1024 * 1024)] // Allow multipart overhead around a file capped at 5 MB.
    public async Task<IActionResult> ValidateFile([FromForm] ValidateStudentImportFileRequest? request, CancellationToken cancellationToken)
    {
        var file = request?.File;
        if (file is null || file.Length == 0)
            throw new ValidationException("file", "Upload an Excel file containing student rows.", "IMPORT_FILE_EMPTY");
        if (file.Length > 5 * 1024 * 1024)
            throw new ValidationException("file", "The file must not exceed 5 MB.", "IMPORT_FILE_SIZE");
        if (!string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            throw new ValidationException("file", "Only .xlsx files are supported. Download the provided template.", "IMPORT_FILE_INVALID");
        await using var stream = file.OpenReadStream();
        return Ok(await _sender.Send(new ValidateStudentImportQuery(stream), cancellationToken));
    }

    [HttpPost("submit")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> Submit([FromBody] SubmitImportBatchCommand command, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpGet]
    public async Task<IActionResult> GetBatches(
        [FromQuery] ImportBatchStatus? status, [FromQuery] string? searchTerm,
        [FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
        => Ok(await _sender.Send(new GetImportBatchesQuery(status, searchTerm, pageNumber, pageSize), cancellationToken));

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetDetail(long id, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new GetImportBatchDetailQuery(id), cancellationToken));

    [HttpPost("{id:long}/approve")]
    [Authorize(Policy = Policies.CoordinatorOrAbove)]
    public async Task<IActionResult> Approve(long id, [FromBody] ApproveStudentImportRequest request, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new ApproveImportBatchCommand(id, request.ExpectedUpdatedAt, request.UpdateExistingProfiles), cancellationToken));

    [HttpPost("{id:long}/reject")]
    [Authorize(Policy = Policies.CoordinatorOrAbove)]
    public async Task<IActionResult> Reject(long id, [FromBody] RejectStudentImportRequest request, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new RejectImportBatchCommand(id, request.ExpectedUpdatedAt, request.RejectionReason), cancellationToken));

    [HttpPost("{id:long}/cancel")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> Cancel(long id, [FromBody] CancelStudentImportRequest request, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new CancelImportBatchCommand(id, request.ExpectedUpdatedAt), cancellationToken));

    [HttpPost("{id:long}/enroll")]
    [Authorize(Policy = Policies.CoordinatorOrAbove)]
    public async Task<IActionResult> Enroll(long id, [FromBody] EnrollBatchStudentsRequest request, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new EnrollBatchStudentsCommand(id, request.ClassId, request.StudentUserIds, request.ExpectedPreviewVersion), cancellationToken));

    [HttpGet("{id:long}/enrollment-preview")]
    [Authorize(Policy = Policies.CoordinatorOrAbove)]
    public async Task<IActionResult> PreviewEnrollment(long id, [FromQuery] long classId, CancellationToken cancellationToken)
        => Ok(await _sender.Send(new GetBatchEnrollmentPreviewQuery(id, classId), cancellationToken));
}

public class ValidateStudentImportFileRequest
{
    public IFormFile? File { get; set; }
}
