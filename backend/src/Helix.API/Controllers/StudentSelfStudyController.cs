using Helix.Application.Common.Responses;
using Helix.Application.Features.LearningCompanion.DailyPlan;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Application.Features.SelfStudy.Queries;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>Personalised self-study for the signed-in student.</summary>
[ApiController]
[Route("api/student/self-study")]
[Authorize(Roles = Roles.Student)]
public sealed class StudentSelfStudyController : ControllerBase
{
    private readonly ISender _sender;

    public StudentSelfStudyController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>What to do today: one main recommendation and up to two others, from the student's skill state. Read only.</summary>
    [HttpGet("recommendations")]
    public async Task<ActionResult<StudentRecommendationsDto>> GetRecommendations(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetStudentRecommendationsQuery(), cancellationToken));

    /// <summary>
    /// Today's plan (Vietnam day): a few short steps and which are done. The first read of a day saves the plan. Not ready
    /// until the daily plan table exists.
    /// </summary>
    [HttpGet("daily-plan")]
    public async Task<ActionResult<DailyPlanDto>> GetDailyPlan(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetDailyPlanQuery(), cancellationToken));

    /// <summary>Chooses 5, 10 or 15 minutes a day; today's plan keeps the steps it has and gains or loses steps at the end.</summary>
    [HttpPut("daily-goal")]
    public async Task<ActionResult<DailyPlanDto>> SetDailyGoal([FromBody] SetDailyGoalCommand command, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    // Practice sessions use only approved questions and grade on the server, so none of these calls an AI model.

    /// <summary>
    /// Starts a new session; an open one of that skill is ended first, unless it was made a moment ago and is untouched (a
    /// double tap). Without a skill, today's suggestion is used.
    /// </summary>
    [HttpPost("sessions")]
    public async Task<ActionResult<SelfStudySessionDto>> Start([FromBody] StartSelfStudySessionCommand command,
        CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    /// <summary>The student's finished sessions, newest first.</summary>
    [HttpGet("sessions")]
    public async Task<ActionResult<PagedResponse<SelfStudyHistoryItemDto>>> History([FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10, CancellationToken cancellationToken = default) =>
        Ok(await _sender.Send(new GetSelfStudyHistoryQuery(pageNumber, pageSize), cancellationToken));

    [HttpGet("sessions/{sessionId:long}")]
    public async Task<ActionResult<SelfStudySessionDto>> GetSession(long sessionId, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetSelfStudySessionQuery(sessionId), cancellationToken));

    /// <summary>Answers one question; the reply holds the right answer and the explanation.</summary>
    [HttpPost("sessions/{sessionId:long}/items/{itemId:long}/answer")]
    public async Task<ActionResult<SelfStudyAnswerResultDto>> Answer(long sessionId, long itemId,
        [FromBody] SelfStudyAnswerRequest request, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new AnswerSelfStudyItemCommand(sessionId, itemId, request.SelectedKeys), cancellationToken));

    [HttpPost("sessions/{sessionId:long}/complete")]
    public async Task<ActionResult<SelfStudySessionDto>> Complete(long sessionId, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new CompleteSelfStudySessionCommand(sessionId), cancellationToken));

    /// <summary>
    /// Ends the sessions the student left open (counted when they have answers, dropped when they have none), and asks in the
    /// background for new AI questions where the student is running out. The Learning Hub sends <paramref name="keepRecent"/>, so
    /// only sessions idle for <c>SelfStudyPolicy.OpenSetIdleTime</c> are ended; without it every open session is, as the old
    /// self-study home of the live site still asks.
    /// </summary>
    [HttpPost("sessions/leave-open")]
    public async Task<ActionResult<object>> LeaveOpen([FromQuery] bool keepRecent, CancellationToken cancellationToken) =>
        Ok(new { closed = await _sender.Send(new LeaveOpenSelfStudySessionsCommand(keepRecent), cancellationToken) });

    [HttpPost("sessions/{sessionId:long}/abandon")]
    public async Task<ActionResult<SelfStudySessionDto>> Abandon(long sessionId, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new AbandonSelfStudySessionCommand(sessionId), cancellationToken));

    /// <summary>Reports an answered question that looks wrong.</summary>
    [HttpPost("items/{itemId:long}/report")]
    public async Task<IActionResult> Report(long itemId, [FromBody] SelfStudyReportRequest request,
        CancellationToken cancellationToken)
    {
        await _sender.Send(new ReportSelfStudyQuestionCommand(itemId, request.Reason, request.Note), cancellationToken);
        return NoContent();
    }
}

public sealed record SelfStudyAnswerRequest(IReadOnlyList<string> SelectedKeys);

public sealed record SelfStudyReportRequest(string Reason, string? Note = null);
