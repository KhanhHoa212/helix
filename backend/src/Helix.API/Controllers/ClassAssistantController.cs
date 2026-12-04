using System.Runtime.ExceptionServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Channels;
using Helix.API.Middlewares;
using Helix.API.Services;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.ConfirmCourseDraft;
using Helix.Application.Features.ClassAssistant.Commands.ConfirmDraft;
using Helix.Application.Features.ClassAssistant.Commands.ConfirmProgramDraft;
using Helix.Application.Features.ClassAssistant.Commands.DeleteConversation;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Commands.SetFeedback;
using Helix.Application.Features.ClassAssistant.Commands.UpdateDraft;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Queries.GetConversation;
using Helix.Application.Features.ClassAssistant.Queries.GetConversations;
using Helix.Application.Features.ClassAssistant.Queries.GetMentorOptions;
using Helix.Application.Features.ClassAssistant.Queries.GetReport;
using Helix.Application.Features.ClassAssistant.Queries.GetReportUsers;
using Helix.Application.Features.ClassAssistant.Queries.GetStats;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace Helix.API.Controllers;

public sealed record UpdateClassAssistantDraftRequest(DateTimeOffset ExpectedVersion, string Language, ClassAssistantDraftEdit Edit);

public sealed record ConfirmClassAssistantDraftRequest(DateTimeOffset ExpectedVersion, string Language);

public sealed record SetClassAssistantFeedbackRequest(short? Rating);

/// <summary>
/// The class creation assistant. Thin: every rule lives in the handlers, which also check the caller's role themselves.
/// Only the message endpoint reaches Gemini, so only it has the AI rate limit.
/// </summary>
[Route("api/class-assistant")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Authorize(Roles = Roles.Admin + "," + Roles.Coordinator)]
public sealed class ClassAssistantController(ISender sender) : BaseApiController
{
    [HttpPost("messages")]
    [EnableRateLimiting(RateLimitingPolicies.AiAssistant)]
    public async Task<IActionResult> SendMessage([FromBody] SendClassAssistantMessageCommand command, CancellationToken cancellationToken) =>
        Ok(await sender.Send(command, cancellationToken));

    /// <summary>
    /// The same turn as <see cref="SendMessage"/>, as newline-delimited JSON: zero or more progress lines (fixed vocabulary,
    /// never user text), then exactly one final line, either the turn or an error. The response only starts once there is
    /// something to write, so a failure before the first line is a normal error response (same status and envelope as the
    /// other endpoint). After that, a failure can only be a line in the body. A client that disconnects cancels the turn.
    /// </summary>
    [HttpPost("messages/stream")]
    [EnableRateLimiting(RateLimitingPolicies.AiAssistant)]
    public async Task SendMessageStream(
        [FromBody] SendClassAssistantMessageCommand command,
        [FromServices] AssistantTurnProgressRelay relay,
        [FromServices] ILogger<ClassAssistantController> logger,
        CancellationToken cancellationToken)
    {
        var channel = Channel.CreateUnbounded<object>(new UnboundedChannelOptions { SingleReader = true });
        relay.Attach(step => channel.Writer.TryWrite(step));

        async Task RunAsync()
        {
            try
            {
                var turn = await sender.Send(command, cancellationToken);
                channel.Writer.TryWrite(turn);
            }
            catch (Exception exception)
            {
                channel.Writer.TryWrite(exception);
            }
            finally
            {
                channel.Writer.TryComplete();
            }
        }

        var running = RunAsync();
        var started = false;
        try
        {
            var json = HttpContext.RequestServices.GetRequiredService<IOptions<Microsoft.AspNetCore.Mvc.JsonOptions>>().Value.JsonSerializerOptions;
            await foreach (var item in channel.Reader.ReadAllAsync(cancellationToken))
            {
                if (item is Exception failure)
                {
                    if (!started)
                    {
                        // Nothing was sent yet: let the exception middleware answer with the usual status and envelope.
                        await running;
                        ExceptionDispatchInfo.Capture(failure).Throw();
                    }

                    // A cancelled turn after the client left is not an error and has nobody to tell.
                    if (cancellationToken.IsCancellationRequested) return;

                    ExceptionResponseMapper.Log(logger, failure, Request.Path);
                    var mapped = ExceptionResponseMapper.Map(failure);
                    await WriteLineAsync(new ErrorLine("error", mapped.Status, mapped.Code, mapped.Message, mapped.Errors), json, cancellationToken);
                    continue;
                }

                if (!started)
                {
                    started = true;
                    Response.StatusCode = StatusCodes.Status200OK;
                    Response.ContentType = "application/x-ndjson";
                    Response.Headers["X-Accel-Buffering"] = "no";
                    HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
                }

                if (item is AssistantProgressStep step)
                    await WriteLineAsync(new ProgressLine("progress", step.Kind.ToString(), step.Tool, step.Hop), json, cancellationToken);
                else
                    await WriteLineAsync(new TurnLine("turn", item), json, cancellationToken);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // The client left: nothing to write to and nothing to report.
        }
        catch (IOException) when (cancellationToken.IsCancellationRequested)
        {
        }
        finally
        {
            // The turn uses this request's database context: it must be finished before the scope is disposed.
            await running;
        }
    }

    private async Task WriteLineAsync<TLine>(TLine line, JsonSerializerOptions options, CancellationToken cancellationToken)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(line, options);
        await Response.Body.WriteAsync(bytes, cancellationToken);
        await Response.Body.WriteAsync(NewLine, cancellationToken);
        await Response.Body.FlushAsync(cancellationToken);
    }

    private static readonly byte[] NewLine = [(byte)0x0A];

    // The lines of the stream. Property names are camelCased by the shared JSON options.
    private sealed record ProgressLine(
        string Type,
        string Step,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Tool,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Hop);

    private sealed record TurnLine(string Type, object Turn);

    private sealed record ErrorLine(string Type, int Status, string? Code, string Message, IDictionary<string, string[]>? Errors);

    [HttpPut("conversations/{id:long}/draft")]
    public async Task<IActionResult> UpdateDraft(long id, [FromBody] UpdateClassAssistantDraftRequest request, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new UpdateClassAssistantDraftCommand(id, request.ExpectedVersion, request.Language, request.Edit), cancellationToken));

    [HttpPost("conversations/{id:long}/confirm")]
    public async Task<IActionResult> ConfirmDraft(long id, [FromBody] ConfirmClassAssistantDraftRequest request, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new ConfirmClassAssistantDraftCommand(id, request.ExpectedVersion, request.Language), cancellationToken));

    [HttpPost("conversations/{id:long}/confirm-program")]
    public async Task<IActionResult> ConfirmProgramDraft(long id, [FromBody] ConfirmClassAssistantDraftRequest request, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new ConfirmAssistantProgramDraftCommand(id, request.ExpectedVersion, request.Language), cancellationToken));

    [HttpPost("conversations/{id:long}/confirm-course")]
    public async Task<IActionResult> ConfirmCourseDraft(long id, [FromBody] ConfirmClassAssistantDraftRequest request, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new ConfirmAssistantCourseDraftCommand(id, request.ExpectedVersion, request.Language), cancellationToken));

    [HttpGet("conversations")]
    public async Task<IActionResult> GetConversations([FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 10, CancellationToken cancellationToken = default) =>
        Ok(await sender.Send(new GetClassAssistantConversationsQuery(pageNumber, pageSize), cancellationToken));

    [HttpGet("conversations/{id:long}")]
    public async Task<IActionResult> GetConversation(long id, CancellationToken cancellationToken, [FromQuery] string? language = null) =>
        Ok(await sender.Send(new GetClassAssistantConversationQuery(id, language), cancellationToken));

    /// <summary>Mentors for the review card's picker: up to 20 active mentors matching the search, with availability for the drafted class.</summary>
    [HttpGet("conversations/{id:long}/mentor-options")]
    public async Task<IActionResult> GetMentorOptions(long id, CancellationToken cancellationToken, [FromQuery] string? search = null, [FromQuery] string language = "vi") =>
        Ok(await sender.Send(new GetClassAssistantMentorOptionsQuery(id, search, language), cancellationToken));

    [HttpDelete("conversations/{id:long}")]
    public async Task<IActionResult> DeleteConversation(long id, CancellationToken cancellationToken)
    {
        await sender.Send(new DeleteClassAssistantConversationCommand(id), cancellationToken);
        return NoContent();
    }

    [HttpPut("messages/{id:long}/feedback")]
    public async Task<IActionResult> SetFeedback(long id, [FromBody] SetClassAssistantFeedbackRequest request, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new SetClassAssistantFeedbackCommand(id, request.Rating), cancellationToken));

    [HttpGet("stats")]
    [Authorize(Policy = Policies.AdminOnly)]
    public async Task<IActionResult> GetStats([FromQuery] int days = 30, CancellationToken cancellationToken = default) =>
        Ok(await sender.Send(new GetClassAssistantStatsQuery(days), cancellationToken));

    /// <summary>Admin report: totals, daily series, per model table and error counts for the last N days. No content.</summary>
    [HttpGet("report")]
    [Authorize(Policy = Policies.AdminOnly)]
    public async Task<IActionResult> GetReport([FromQuery] int days = 30, CancellationToken cancellationToken = default) =>
        Ok(await sender.Send(new GetClassAssistantReportQuery(days), cancellationToken));

    /// <summary>Admin report: one page of per-person usage counts for the last N days. No content.</summary>
    [HttpGet("report/users")]
    [Authorize(Policy = Policies.AdminOnly)]
    public async Task<IActionResult> GetReportUsers(
        [FromQuery] int days = 30, [FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 10, CancellationToken cancellationToken = default) =>
        Ok(await sender.Send(new GetClassAssistantUserUsageQuery(days, pageNumber, pageSize), cancellationToken));
}
