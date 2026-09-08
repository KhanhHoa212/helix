using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class SessionsController : BaseApiController
{
    [HttpGet]
    public IActionResult GetSessions() => Ok("Sessions endpoint - to be implemented");
}
