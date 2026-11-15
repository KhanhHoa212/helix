using Helix.Application.Features.Vocabulary.Commands;
using Helix.Application.Features.Vocabulary.Queries;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

/// <summary>TOEIC vocabulary lessons and memory tests that earn pond coins.</summary>
[ApiController]
[Route("api/student/vocab")]
[Authorize(Roles = Roles.Student)]
public sealed class StudentVocabularyController(ISender sender) : ControllerBase
{
    public sealed record AnswerBody(int QuestionId, int? Choice, string? Text);
    public sealed record LessonBody(int List, int Lesson);

    [HttpGet]
    public async Task<IActionResult> Overview(CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetVocabOverviewQuery(), cancellationToken));

    [HttpGet("lists/{list:int}/lessons/{lesson:int}")]
    public async Task<IActionResult> Lesson(int list, int lesson, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetVocabLessonQuery(list, lesson), cancellationToken));

    [HttpGet("notebook")]
    public async Task<IActionResult> Notebook(CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetVocabNotebookQuery(), cancellationToken));

    [HttpPost("study")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> StartStudy([FromBody] LessonBody body, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new StartVocabStudyCommand(body.List, body.Lesson), cancellationToken));

    [HttpPost("study/{sessionId:guid}/ping")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Ping(Guid sessionId, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new PingVocabStudyCommand(sessionId), cancellationToken));

    [HttpPost("tests")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> StartTest([FromBody] LessonBody body, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new StartVocabTestCommand(body.List, body.Lesson), cancellationToken));

    [HttpPost("tests/{attemptId:guid}/answers")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Answer(Guid attemptId, [FromBody] AnswerBody body, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new AnswerVocabQuestionCommand(attemptId, body.QuestionId, body.Choice, body.Text), cancellationToken));

    [HttpPost("tests/{attemptId:guid}/finish")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Finish(Guid attemptId, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new FinishVocabTestCommand(attemptId), cancellationToken));
}
