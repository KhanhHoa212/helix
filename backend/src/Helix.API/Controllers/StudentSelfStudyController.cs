using Helix.Application.Features.LearningCompanion.Recommendations;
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
}
