using Helix.Application.Features.Exercises.Commands.SaveExerciseResponse;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Exercises.Queries.GetStudentExercise;
using Helix.Application.Features.Submissions.Commands.CreateSubmission;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Student)]
[Route("api/assignments/{assignmentId:long}/exercise")]
public class StudentExercisesController(IMediator mediator) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> Get(long assignmentId, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new GetStudentExerciseQuery(assignmentId), cancellationToken));

    [HttpPut("response")]
    public async Task<IActionResult> Save(long assignmentId, [FromBody] ExerciseResponseRequest request, CancellationToken cancellationToken) =>
        Ok(new { updatedAt = await mediator.Send(new SaveExerciseResponseCommand(assignmentId, request.Answers, request.ExpectedUpdatedAt), cancellationToken) });

    [HttpPost("submit")]
    public async Task<IActionResult> Submit(long assignmentId, [FromBody] SubmitExerciseRequest request, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new CreateSubmissionCommand(assignmentId, null, [], request.IdempotencyKey, request.Answers), cancellationToken));
}
public record ExerciseResponseRequest(IReadOnlyList<ExerciseAnswerDto> Answers, DateTimeOffset? ExpectedUpdatedAt);
public record SubmitExerciseRequest(IReadOnlyList<ExerciseAnswerDto> Answers, Guid IdempotencyKey);
