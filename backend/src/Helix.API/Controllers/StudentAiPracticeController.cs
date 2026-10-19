using Helix.Application.Features.AiPractice.Commands.GenerateAiSkillWorkout;
using Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;
using Helix.Application.Features.AiPractice.Commands.StartAiPracticeSession;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[ApiController]
[Route("api/student/ai-practice")]
[Authorize(Roles = Roles.Student)]
public sealed class StudentAiPracticeController : ControllerBase
{
    private readonly ISender _sender;

    public StudentAiPracticeController(ISender sender)
    {
        _sender = sender;
    }

    [HttpGet("context")]
    public async Task<IActionResult> GetContext(CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        return Ok(result);
    }

    [HttpPost("sessions")]
    public async Task<IActionResult> StartSession(
        [FromBody] StartAiPracticeSessionCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("sessions/{sessionId:long}/turns")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> SendTurn(
        long sessionId,
        [FromForm] SendAiTurnFormRequest request,
        CancellationToken cancellationToken)
    {
        await using var audioStream = request.Audio?.OpenReadStream();
        var command = new SendAiPracticeTurnCommand(
            SessionId: sessionId,
            Text: request.Text,
            AudioStream: audioStream,
            AudioFileName: request.Audio?.FileName,
            AudioContentType: request.Audio?.ContentType,
            AudioFileSize: request.Audio?.Length);

        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("workout")]
    public async Task<IActionResult> GenerateWorkout(
        [FromBody] GenerateAiSkillWorkoutCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }
}

public sealed class SendAiTurnFormRequest
{
    public string? Text { get; set; }
    public IFormFile? Audio { get; set; }
}