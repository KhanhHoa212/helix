using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class ProgramsController : BaseApiController
{
    [HttpGet]
    public IActionResult GetPrograms() => Ok("Programs endpoint - to be implemented");
}
