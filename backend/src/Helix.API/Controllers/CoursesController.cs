using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class CoursesController : BaseApiController
{
    [HttpGet]
    public IActionResult GetCourses() => Ok("Courses endpoint - to be implemented");
}
