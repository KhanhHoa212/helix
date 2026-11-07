using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Common.Responses;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public sealed class AdaptivePlacementController(IMediator mediator) : BaseApiController
{
    [HttpGet("availability"),Authorize(Roles=Roles.Student)]
    public Task<AdaptivePlacementAvailability> Availability(CancellationToken ct)=>mediator.Send(new GetAdaptivePlacementAvailabilityQuery(),ct);
    [HttpPost("start"),Authorize(Roles=Roles.Student)]
    public Task<AdaptivePlacementState> Start(CancellationToken ct)=>mediator.Send(new StartAdaptivePlacementCommand(),ct);
    [HttpGet("attempts/{id:long}"),Authorize(Roles=Roles.Student)]
    public Task<AdaptivePlacementState> State(long id,CancellationToken ct)=>mediator.Send(new GetAdaptivePlacementStateQuery(id),ct);
    public sealed record AnswerBody(long BlockId,long ExpectedRevision,PlacementAnswer[] Answers);
    public sealed record FinishBody(long ExpectedRevision,long? BlockId,PlacementAnswer[] Answers);
    public sealed record AudioBody(long BlockId,string RequestKey);
    [HttpPost("attempts/{id:long}/answers"),Authorize(Roles=Roles.Student)]
    public Task<AdaptivePlacementState> Save(long id,AnswerBody body,CancellationToken ct)=>
        mediator.Send(new SaveAdaptivePlacementAnswersCommand(id,body.BlockId,body.ExpectedRevision,body.Answers),ct);
    [HttpPost("attempts/{id:long}/next"),Authorize(Roles=Roles.Student)]
    public Task<AdaptivePlacementState> Next(long id,AnswerBody body,CancellationToken ct)=>
        mediator.Send(new SubmitAdaptivePlacementBlockCommand(id,body.BlockId,body.ExpectedRevision,body.Answers),ct);
    [HttpPost("attempts/{id:long}/finish"),Authorize(Roles=Roles.Student)]
    public Task<AdaptivePlacementState> Finish(long id,FinishBody body,CancellationToken ct)=>
        mediator.Send(new FinishAdaptivePlacementCommand(id,body.ExpectedRevision,body.BlockId,body.Answers),ct);
    [HttpPost("attempts/{id:long}/audio"),Authorize(Roles=Roles.Student)]
    public Task<PlacementAudioGrant> Audio(long id,AudioBody body,CancellationToken ct)=>
        mediator.Send(new RequestAdaptivePlacementAudioCommand(id,body.BlockId,body.RequestKey),ct);
    [HttpGet("attempts/{id:long}/result"),Authorize(Roles=Roles.Student+","+Roles.Coordinator)]
    public Task<AdaptivePlacementResult> Result(long id,CancellationToken ct)=>mediator.Send(new GetAdaptivePlacementResultQuery(id),ct);
    [HttpGet("students/{id:long}/history"),Authorize(Roles=Roles.Student+","+Roles.Coordinator)]
    public Task<PagedResponse<PlacementHistoryRow>> History(long id,[FromQuery] long? programId=null,[FromQuery] int pageNumber=1,[FromQuery] int pageSize=10,CancellationToken ct=default)=>
        mediator.Send(new GetPlacementHistoryQuery(id,programId,pageNumber,pageSize),ct);
}
