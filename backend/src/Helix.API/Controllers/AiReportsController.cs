using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiReports;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// Admin reports over every AI feature (counts, tokens and timings, never content). Thin: the handlers re-check the role.
/// The route is explicit so it is <c>api/ai-reports</c> and not <c>api/AiReports</c>.
/// </summary>
[Route("api/ai-reports")]
[Authorize(Policy = Policies.AdminOnly)]
public sealed class AiReportsController(ISender sender) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> GetOverview([FromQuery] int days = 30, CancellationToken cancellationToken = default) =>
        Ok(await sender.Send(new GetAiReportOverviewQuery(days), cancellationToken));

    [HttpGet("{feature}")]
    public async Task<IActionResult> GetFeature(
        string feature, [FromQuery] int days = 30, CancellationToken cancellationToken = default) =>
        Ok(await sender.Send(new GetAiFeatureReportQuery(ParseFeature(feature), days), cancellationToken));

    [HttpGet("{feature}/users")]
    public async Task<IActionResult> GetFeatureUsers(
        string feature,
        [FromQuery] int days = 30,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default) =>
        Ok(await sender.Send(new GetAiFeatureUsersQuery(ParseFeature(feature), days, pageNumber, pageSize), cancellationToken));

    /// <summary>The feature is addressed by its name (any casing). A number, a list or an unknown name is a 404, not a 400.</summary>
    internal static AiFeature ParseFeature(string value) =>
        Enum.TryParse<AiFeature>(value, ignoreCase: true, out var feature)
        && value.All(char.IsAsciiLetter) && Enum.IsDefined(feature)
            ? feature
            : throw new NotFoundException("AiFeature", value);
}
