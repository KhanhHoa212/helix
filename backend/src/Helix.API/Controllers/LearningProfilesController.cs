using Helix.Application.Features.StudentProfile.Commands.UpdateProfile;
using Helix.Application.Features.StudentProfile.Queries.GetProfile;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Student)] 
public class LearningProfilesController : BaseApiController
{
    private readonly IMediator _mediator;

    public LearningProfilesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    /// Gets the current student's learning profile.
    [HttpGet("me")]
    public async Task<IActionResult> getLearningProfile(CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetProfileQuery(), cancellationToken);
        if (result == null)
        {
            return NotFound(new { message = "Profile not found." });
        }

        return Ok(result);
    }

    /// Creates or updates the current student's learning profile.
    [HttpPut("me")]
    public async Task<IActionResult> updateLearningProfile([FromBody] UpdateProfileCommand command, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(command, cancellationToken);
        return Ok(result);
    }
}
