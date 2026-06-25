using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class AttendanceController : BaseApiController
{
    [HttpGet]
    public IActionResult GetAttendance() => Ok("Attendance endpoint - to be implemented");
}
