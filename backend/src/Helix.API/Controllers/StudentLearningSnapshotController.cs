using Helix.Application.Features.LearningCompanion.Snapshot;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>Where the signed-in student stands, in one read, for the Learning Hub, the overview and the profile.</summary>
[ApiController]
[Route("api/student/learning-snapshot")]
[Authorize(Roles = Roles.Student)]
public sealed class StudentLearningSnapshotController : ControllerBase
{
    private readonly ISender _sender;

    public StudentLearningSnapshotController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>
    /// The skills, the topics to review, the recommendations, today's plan, the placement state and the study streak. The first read of a
    /// day saves today's plan, as the daily-plan read does.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<LearningSnapshotDto>> Get(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetLearningSnapshotQuery(), cancellationToken));
}
