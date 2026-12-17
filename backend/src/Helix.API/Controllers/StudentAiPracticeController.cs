using Helix.Application.Features.AiPractice.Commands.CheckWorkoutAnswer;
using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.Commands.ExtendAiPracticeSession;
using Helix.Application.Features.AiPractice.Commands.GenerateMistakeWorkout;
using Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;
using Helix.Application.Features.AiPractice.Commands.StartAiPracticeSession;
using Helix.Application.Features.AiPractice.Commands.SubmitFixItAttempt;
using Helix.Application.Features.AiPractice.Commands.SubmitWorkoutResults;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetFixItItems;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Application.Features.AiPractice.Queries.GetListeningDictation;
using Helix.Application.Features.AiPractice.Queries.GetListeningVideos;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;
using Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;
using Helix.Application.Features.AiPractice.Queries.GetVideoTranscript;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessionDetail;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessions;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace Helix.API.Controllers;

[ApiController]
[Route("api/student/ai-practice")]
[Authorize(Roles = Roles.Student)]
public sealed class StudentAiPracticeController : ControllerBase
{
    private readonly ISender _sender;
    private readonly ILogger<StudentAiPracticeController> _logger;

    public StudentAiPracticeController(ISender sender, ILogger<StudentAiPracticeController> logger)
    {
        _sender = sender;
        _logger = logger;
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
        [FromQuery] string? scenarioId = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _sender.Send(
            new GetStudentAiPracticeSessionsQuery(pageNumber, pageSize, status, scenarioId),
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
    [EnableRateLimiting(RateLimitingPolicies.AiSpeaking)]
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
            AudioFileSize: request.Audio?.Length,
            UsedHint: request.UsedHint);

        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Same as <see cref="SendTurn"/>, answered as newline-delimited JSON events so the reply can be
    /// spoken before the feedback is written and saved:
    /// <c>{"type":"reply","transcript":...,"text":...}</c> as soon as Gemini has written the reply, then
    /// <c>{"type":"turns","turns":[...]}</c> (the same body <see cref="SendTurn"/> returns). An error
    /// before the first event is an ordinary error response; after it, an
    /// <c>{"type":"error","status":...,"message":...,"code":...}</c> event.
    /// </summary>
    [HttpPost("sessions/{sessionId:long}/turns/stream")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    [EnableRateLimiting(RateLimitingPolicies.AiSpeaking)]
    public async Task SendTurnStream(
        long sessionId,
        [FromForm] SendAiTurnFormRequest request,
        CancellationToken cancellationToken)
    {
        var jsonOptions = HttpContext.RequestServices
            .GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;
        var writeLock = new SemaphoreSlim(1, 1);

        async Task WriteEventAsync(object payload, CancellationToken token)
        {
            await writeLock.WaitAsync(token);
            try
            {
                if (!Response.HasStarted)
                {
                    Response.StatusCode = StatusCodes.Status200OK;
                    Response.ContentType = "application/x-ndjson; charset=utf-8";
                    Response.Headers.CacheControl = "no-cache, no-transform";
                    Response.Headers["X-Accel-Buffering"] = "no"; // nginx: pass each event through
                }

                await JsonSerializer.SerializeAsync(Response.Body, payload, payload.GetType(), jsonOptions, token);
                await Response.Body.WriteAsync("\n"u8.ToArray(), token);
                await Response.Body.FlushAsync(token);
            }
            finally
            {
                writeLock.Release();
            }
        }

        await using var audioStream = request.Audio?.OpenReadStream();
        var command = new SendAiPracticeTurnCommand(
            SessionId: sessionId,
            Text: request.Text,
            AudioStream: audioStream,
            AudioFileName: request.Audio?.FileName,
            AudioContentType: request.Audio?.ContentType,
            AudioFileSize: request.Audio?.Length,
            UsedHint: request.UsedHint,
            OnReplyReady: (preview, token) => WriteEventAsync(
                new { type = "reply", transcript = preview.StudentTranscript, text = preview.AiReplyText },
                token));

        try
        {
            var turns = await _sender.Send(command, cancellationToken);
            await WriteEventAsync(new { type = "turns", turns }, cancellationToken);
        }
        catch (Exception ex) when (Response.HasStarted && !cancellationToken.IsCancellationRequested)
        {
            // The 200 status is already sent: report the failure as the last event instead.
            var (status, message, code) = ex switch
            {
                AiQuotaExceededException quota => (StatusCodes.Status429TooManyRequests, ex.Message, quota.Code),
                ConflictException conflict => (StatusCodes.Status409Conflict, ex.Message, conflict.Code),
                NotFoundException => (StatusCodes.Status404NotFound, ex.Message, (string?)null),
                _ => (StatusCodes.Status500InternalServerError, "An unexpected error occurred.", (string?)null)
            };
            if (status == StatusCodes.Status500InternalServerError)
                _logger.LogError(ex, "Streamed AI turn failed after the reply was sent (session {SessionId}).", sessionId);
            else
                _logger.LogWarning("Streamed AI turn rejected after the reply was sent ({Code}): {Message}", code, ex.Message);

            await WriteEventAsync(new { type = "error", status, message, code }, CancellationToken.None);
        }
    }

    [HttpGet("sessions/{sessionId:long}/fix-it")]
    public async Task<IActionResult> GetFixItItems(long sessionId, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new GetFixItItemsQuery(sessionId), cancellationToken);
        return Ok(result);
    }

    [HttpPost("fix-it/attempts")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    [EnableRateLimiting(RateLimitingPolicies.AiSpeaking)]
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

    /// <summary>The listening library: curated videos whose full transcripts are saved with the app.</summary>
    [HttpGet("listening-videos")]
    public async Task<IActionResult> GetListeningVideos(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetListeningVideosQuery(), cancellationToken));

    /// <summary>
    /// Writes a new quiz for a library video at the student's level. A POST because every call writes new questions;
    /// the body carries the questions of the student's last try so they are not repeated.
    /// </summary>
    [HttpPost("listening-quiz")]
    public async Task<IActionResult> CreateListeningQuiz(
        [FromBody] GetListeningQuizQuery query,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(query, cancellationToken);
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

    /// <summary>
    /// Picks real sentences of a library video for the student to hear one by one and type (dictation mode). A POST
    /// because every call picks new sentences.
    /// </summary>
    [HttpPost("listening-dictation")]
    public async Task<IActionResult> CreateListeningDictation(
        [FromBody] GetListeningDictationQuery query,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpPost("listening-dictation/attempts")]
    public async Task<IActionResult> SubmitListeningDictation(
        [FromBody] SubmitListeningDictationCommand command,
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
    [EnableRateLimiting(RateLimitingPolicies.AiSpeaking)]
    public async Task<IActionResult> CompleteSession(
        long sessionId,
        CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new CompleteAiPracticeSessionCommand(sessionId), cancellationToken);
        return Ok(result);
    }

    [HttpPost("workout/mistakes")]
    [EnableRateLimiting(RateLimitingPolicies.AiGeneration)]
    public async Task<IActionResult> GenerateMistakeWorkout(
        [FromBody] GenerateMistakeWorkoutRequest? request,
        CancellationToken cancellationToken)
    {
        var command = new GenerateMistakeWorkoutCommand(
            Mode: request?.Mode ?? "adaptive_mix",
            FromSessionId: request?.FromSessionId,
            Topic: request?.Topic);

        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    /// <summary>Checks one answer of a mistake-review set as soon as it is given; the first choice for a question is the one that counts.</summary>
    [HttpPost("workout/mistakes/check")]
    public async Task<IActionResult> CheckWorkoutAnswer(
        [FromBody] CheckWorkoutAnswerRequest request,
        CancellationToken cancellationToken)
    {
        var command = new CheckWorkoutAnswerCommand(request.WorkoutToken ?? string.Empty, request.QuestionId ?? string.Empty,
            request.OptionId ?? string.Empty);
        return Ok(await _sender.Send(command, cancellationToken));
    }

    [HttpPost("workout/submit-results")]
    public async Task<IActionResult> SubmitWorkoutResults(
        [FromBody] SubmitWorkoutResultsRequest request,
        CancellationToken cancellationToken)
    {
        var command = new SubmitWorkoutResultsCommand(request.WorkoutToken ?? string.Empty, request.Answers ?? []);
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }
}

public sealed class SendAiTurnFormRequest
{
    public string? Text { get; set; }
    public IFormFile? Audio { get; set; }
    /// <summary>A suggested reply or nudge was on screen when the learner spoke.</summary>
    public bool UsedHint { get; set; }
}

public sealed class FixItAttemptFormRequest
{
    public string? MistakeId { get; set; }
    public int AttemptNumber { get; set; } = 1;
    public IFormFile? Audio { get; set; }
}

public sealed record GenerateMistakeWorkoutRequest(string? Mode, long? FromSessionId, string? Topic = null);

/// <summary>The set's protected answer key, as the set came, and the option chosen for each question.</summary>
public sealed record CheckWorkoutAnswerRequest(string? WorkoutToken, string? QuestionId, string? OptionId);

public sealed record SubmitWorkoutResultsRequest(string? WorkoutToken, IReadOnlyList<WorkoutAnswerInput>? Answers);
