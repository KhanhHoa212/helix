using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class AIController : BaseApiController
{
    [HttpGet("health")]
    public IActionResult Health() => Ok("AI endpoint - to be implemented in the future");
}
