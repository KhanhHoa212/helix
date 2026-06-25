using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class ClassesController : BaseApiController
{
    [HttpGet]
    public IActionResult GetClasses() => Ok("Classes endpoint - to be implemented");
}
