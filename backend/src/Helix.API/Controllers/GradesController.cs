using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class GradesController : BaseApiController
{
    [HttpGet]
    public IActionResult GetGrades() => Ok("Grades endpoint - to be implemented");
}
