using Helix.Application.Features.ProficiencySummary;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

/// <summary>The overall AI summary on the student's proficiency profile (docs/development/proficiency-profile-plan.md, PP5).</summary>
[ApiController]
[Route("api/student/proficiency-summary")]
[Authorize(Roles = Roles.Student)]
public sealed class StudentProficiencySummaryController(ISender sender) : ControllerBase
{
    /// <summary>The stored summary or what to show instead. Never asks an AI.</summary>
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] string? language, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetProficiencySummaryQuery(language), cancellationToken));

    /// <summary>Writes a new summary when the stored one is missing, out of date or failed; a current one is returned as it is.</summary>
    [HttpPost]
    [EnableRateLimiting(RateLimitingPolicies.AiGeneration)]
    public async Task<IActionResult> Generate([FromQuery] string? language, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GenerateProficiencySummaryCommand(language), cancellationToken));
}
