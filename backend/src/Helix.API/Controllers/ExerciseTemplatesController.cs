using Helix.Application.Features.ExerciseTemplates.Commands.AssignTemplateToSession;
using Helix.Application.Features.ExerciseTemplates.Commands.CreateExerciseTemplate;
using Helix.Application.Features.ExerciseTemplates.Commands.DeleteExerciseTemplate;
using Helix.Application.Features.ExerciseTemplates.Commands.ImportExerciseTemplate;
using Helix.Application.Features.ExerciseTemplates.Commands.RetryExerciseTemplate;
using Helix.Application.Features.ExerciseTemplates.Commands.SaveTemplateFromAssignment;
using Helix.Application.Features.ExerciseTemplates.Commands.UpdateExerciseTemplate;
using Helix.Application.Features.ExerciseTemplates.Queries.GetExerciseTemplateById;
using Helix.Application.Features.ExerciseTemplates.Queries.GetExerciseTemplates;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Mentor)]
[Route("api/exercise-templates")]
[Route("api/[controller]")]
public class ExerciseTemplatesController : BaseApiController
{
    private readonly IMediator _mediator;

    public ExerciseTemplatesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet]
    public async Task<IActionResult> GetTemplates(
        [FromQuery] GetExerciseTemplatesQuery query,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(query, cancellationToken));

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetTemplateById(
        long id,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetExerciseTemplateByIdQuery(id), cancellationToken));

    [HttpPost]
    public async Task<IActionResult> Create(
        [FromBody] CreateExerciseTemplateCommand command,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(command, cancellationToken));

    [HttpPost("import")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(12_582_912)]
    public async Task<IActionResult> Import(
        [FromForm] ImportExerciseTemplateRequest request,
        CancellationToken cancellationToken)
    {
        await using var stream = request.File.OpenReadStream();
        var command = new ImportExerciseTemplateCommand(
            request.Title,
            request.SkillAreaId,
            request.File.FileName,
            request.File.ContentType,
            request.File.Length,
            stream);
        return Ok(await _mediator.Send(command, cancellationToken));
    }

    [HttpPut("{id:long}")]
    public async Task<IActionResult> Update(
        long id,
        [FromBody] UpdateExerciseTemplateRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new UpdateExerciseTemplateCommand(
            id, request.Title, request.SkillAreaId, request.DraftJson, request.ExpectedUpdatedAt), cancellationToken));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(
        long id,
        [FromBody] DeleteExerciseTemplateRequest request,
        CancellationToken cancellationToken)
    {
        await _mediator.Send(new DeleteExerciseTemplateCommand(id, request.ExpectedUpdatedAt), cancellationToken);
        return NoContent();
    }

    [HttpPost("{id:long}/retry")]
    public async Task<IActionResult> Retry(
        long id,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new RetryExerciseTemplateCommand(id), cancellationToken));

    [HttpPost("from-assignment/{assignmentId:long}")]
    public async Task<IActionResult> FromAssignment(
        long assignmentId,
        [FromBody] SaveFromAssignmentRequest? request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new SaveTemplateFromAssignmentCommand(assignmentId, request?.Title), cancellationToken));

    [HttpPost("{id:long}/assign")]
    public async Task<IActionResult> Assign(
        long id,
        [FromBody] AssignTemplateRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new AssignTemplateToSessionCommand(
            id,
            request.ClassId,
            request.SessionId,
            request.Title,
            request.Deadline,
            request.IdempotencyKey), cancellationToken));
}

public record UpdateExerciseTemplateRequest(
    string Title,
    int SkillAreaId,
    string DraftJson,
    DateTimeOffset ExpectedUpdatedAt);

public record DeleteExerciseTemplateRequest(DateTimeOffset ExpectedUpdatedAt);

public record SaveFromAssignmentRequest(string? Title);

public record AssignTemplateRequest(
    long ClassId,
    long? SessionId,
    string Title,
    DateTimeOffset Deadline,
    string IdempotencyKey);

public class ImportExerciseTemplateRequest
{
    public string Title { get; set; } = string.Empty;
    public int SkillAreaId { get; set; }
    public IFormFile File { get; set; } = null!;
}
