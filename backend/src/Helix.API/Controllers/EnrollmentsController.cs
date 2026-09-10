using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class EnrollmentsController : BaseApiController
{
    [HttpGet]
    public IActionResult GetEnrollments() => Ok("Enrollments endpoint - to be implemented");
}
