using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class MentorsController : BaseApiController
{
    // TODO: Inject IMediator and implement endpoints
    [HttpGet]
    public IActionResult GetMentors() => Ok("Mentors endpoint - to be implemented");
}
