using Helix.Application.Features.StudentProfile.Commands.UpdateProfile;
using Helix.Application.Features.StudentProfile.Queries.GetProfile;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = "student")] // Only Students can access their learning profile
public class StudentProfilesController : BaseApiController
{
    private readonly IMediator _mediator;

    public StudentProfilesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    /// <summary>
    /// Gets the current student's learning profile.
    /// </summary>
    [HttpGet("me")]
    public async Task<IActionResult> GetMyProfile()
    {
        var result = await _mediator.Send(new GetProfileQuery());
        if (result == null)
        {
            return NotFound(new { message = "Profile not found." });
        }

        return Ok(result);
    }

    /// <summary>
    /// Creates or updates the current student's learning profile.
    /// </summary>
    [HttpPut("me")]
    public async Task<IActionResult> UpdateMyProfile([FromBody] UpdateProfileCommand command)
    {
        var result = await _mediator.Send(command);
        return Ok(result);
    }
}
