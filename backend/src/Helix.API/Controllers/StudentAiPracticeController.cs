using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.Commands.ExtendAiPracticeSession;
using Helix.Application.Features.AiPractice.Commands.GenerateAiSkillWorkout;
using Helix.Application.Features.AiPractice.Commands.GenerateMistakeWorkout;
using Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;
using Helix.Application.Features.AiPractice.Commands.StartAiPracticeSession;
using Helix.Application.Features.AiPractice.Commands.SubmitFixItAttempt;
using Helix.Application.Features.AiPractice.Commands.SubmitWorkoutResults;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetFixItItems;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;
using Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;
using Helix.Application.Features.AiPractice.Queries.GetVideoTranscript;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessionDetail;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessions;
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

    [HttpGet("sessions")]
    public async Task<IActionResult> GetSessions(
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? status = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _sender.Send(
            new GetStudentAiPracticeSessionsQuery(pageNumber, pageSize, status),
            cancellationToken);
        return Ok(result);
    }

    [HttpGet("sessions/{sessionId:long}")]
    public async Task<IActionResult> GetSessionDetail(
        long sessionId,
        CancellationToken cancellationToken = default)
    {
        var result = await _sender.Send(
            new GetStudentAiPracticeSessionDetailQuery(sessionId),
            cancellationToken);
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

    [HttpGet("sessions/{sessionId:long}/fix-it")]
    public async Task<IActionResult> GetFixItItems(long sessionId, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new GetFixItItemsQuery(sessionId), cancellationToken);
        return Ok(result);
    }

    [HttpPost("fix-it/attempts")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> SubmitFixItAttempt(
        [FromForm] FixItAttemptFormRequest request,
        CancellationToken cancellationToken)
    {
        await using var audioStream = request.Audio?.OpenReadStream();
        var result = await _sender.Send(new SubmitFixItAttemptCommand(
            MistakeId: request.MistakeId ?? string.Empty,
            AttemptNumber: request.AttemptNumber,
            AudioStream: audioStream,
            AudioFileName: request.Audio?.FileName,
            AudioContentType: request.Audio?.ContentType,
            AudioFileSize: request.Audio?.Length), cancellationToken);
        return Ok(result);
    }

    [HttpGet("listening-quiz")]
    public async Task<IActionResult> GetListeningQuiz(
        [FromQuery] string videoId,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new GetListeningQuizQuery(videoId ?? string.Empty), cancellationToken);
        return Ok(result);
    }

    [HttpPost("listening-quiz/attempts")]
    public async Task<IActionResult> SubmitListeningQuizAttempt(
        [FromBody] SubmitListeningQuizAttemptCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpGet("listening-quiz/results")]
    public async Task<IActionResult> GetListeningQuizResults(CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new GetListeningQuizResultsQuery(), cancellationToken);
        return Ok(result);
    }

    [HttpDelete("listening-quiz/opened/{videoId}")]
    public async Task<IActionResult> ForgetListeningVideo(string videoId, CancellationToken cancellationToken)
    {
        await _sender.Send(new ForgetListeningVideoCommand(videoId), cancellationToken);
        return NoContent();
    }

    [HttpPost("listening-quiz/reports")]
    public async Task<IActionResult> ReportListeningQuestion(
        [FromBody] ReportListeningQuestionCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpGet("video-transcript")]
    public async Task<IActionResult> GetVideoTranscript(
        [FromQuery] string videoId,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new GetVideoTranscriptQuery(videoId ?? string.Empty), cancellationToken);
        return Ok(result);
    }

    [HttpPost("sessions/{sessionId:long}/extend")]
    public async Task<IActionResult> ExtendSession(
        long sessionId,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new ExtendAiPracticeSessionCommand(sessionId), cancellationToken);
        return Ok(result);
    }

    [HttpPost("sessions/{sessionId:long}/complete")]
    public async Task<IActionResult> CompleteSession(
        long sessionId,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new CompleteAiPracticeSessionCommand(sessionId), cancellationToken);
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

    [HttpPost("workout/mistakes")]
    public async Task<IActionResult> GenerateMistakeWorkout(
        [FromBody] GenerateMistakeWorkoutRequest? request,
        CancellationToken cancellationToken)
    {
        var command = new GenerateMistakeWorkoutCommand(
            Mode: request?.Mode ?? "adaptive_mix",
            FromSessionId: request?.FromSessionId);

        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("workout/submit-results")]
    public async Task<IActionResult> SubmitWorkoutResults(
        [FromBody] SubmitWorkoutResultsRequest request,
        CancellationToken cancellationToken)
    {
        var command = new SubmitWorkoutResultsCommand(request.Results ?? []);
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }
}

public sealed class SendAiTurnFormRequest
{
    public string? Text { get; set; }
    public IFormFile? Audio { get; set; }
}

public sealed class FixItAttemptFormRequest
{
    public string? MistakeId { get; set; }
    public int AttemptNumber { get; set; } = 1;
    public IFormFile? Audio { get; set; }
}

public sealed record GenerateMistakeWorkoutRequest(string? Mode, long? FromSessionId);

public sealed record SubmitWorkoutResultsRequest(IReadOnlyList<WorkoutAnswerResultItem>? Results);
