using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class AssignmentsController : BaseApiController
{
    [HttpGet]
    public IActionResult GetAssignments() => Ok("Assignments endpoint - to be implemented");
}
