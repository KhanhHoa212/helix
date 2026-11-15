using Helix.Application.Features.DolphinPond.Commands.AdoptDolphin;
using Helix.Application.Features.DolphinPond.Commands.BuyPondItem;
using Helix.Application.Features.DolphinPond.Commands.ClaimPondRewards;
using Helix.Application.Features.DolphinPond.Commands.CheckInPond;
using Helix.Application.Features.DolphinPond.Commands.ChangeDolphin;
using Helix.Application.Features.DolphinPond.Commands.EquipPondItem;
using Helix.Application.Features.DolphinPond.Commands.UpgradeDolphin;
using Helix.Application.Features.DolphinPond.Commands.DigestPondMeal;
using Helix.Application.Features.DolphinPond.Commands.FeedDolphin;
using Helix.Application.Features.DolphinPond.Queries.GetMyPond;
using Helix.Application.Features.DolphinPond.Queries.GetPondLeaderboard;
using Helix.Application.Features.DolphinPond.Queries.GetPondLedger;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

/// <summary>The dolphin each student raises with coins earned from study.</summary>
[ApiController]
[Route("api/student/pond")]
[Authorize(Roles = Roles.Student)]
[RequestSizeLimit(4096)]
public sealed class StudentPondController : ControllerBase
{
    private readonly ISender _sender;

    public StudentPondController(ISender sender)
    {
        _sender = sender;
    }

    [HttpGet]
    public async Task<IActionResult> GetMine(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetMyPondQuery(), cancellationToken));

    [HttpPost("adopt")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Adopt([FromBody] AdoptDolphinCommand command, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    [HttpPost("claim")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Claim(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new ClaimPondRewardsCommand(), cancellationToken));

    [HttpPost("check-in")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> CheckIn(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new CheckInPondCommand(), cancellationToken));

    [HttpPost("change")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Change([FromBody] ChangeDolphinCommand command, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    [HttpPost("buy")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Buy([FromBody] BuyPondItemCommand command, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    [HttpPut("equip")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Equip([FromBody] EquipPondItemCommand command, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    [HttpGet("leaderboard")]
    public async Task<IActionResult> Leaderboard([FromQuery] int take = 20, CancellationToken cancellationToken = default) =>
        Ok(await _sender.Send(new GetPondLeaderboardQuery(take), cancellationToken));

    [HttpPost("upgrade")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Upgrade([FromBody] UpgradeDolphinCommand command, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    [HttpPost("feed")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Feed([FromBody] FeedDolphinCommand command, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(command, cancellationToken));

    [HttpGet("ledger")]
    public async Task<IActionResult> Ledger([FromQuery] int page = 1, [FromQuery] int pageSize = 8, CancellationToken cancellationToken = default) =>
        Ok(await _sender.Send(new GetPondLedgerQuery(page, pageSize), cancellationToken));

    [HttpPost("digest")]
    [EnableRateLimiting(RateLimitingPolicies.PondWrite)]
    public async Task<IActionResult> Digest(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new DigestPondMealCommand(), cancellationToken));
}
