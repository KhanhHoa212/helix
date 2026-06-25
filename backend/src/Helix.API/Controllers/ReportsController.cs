using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class ReportsController : BaseApiController
{
    [HttpGet]
    public IActionResult GetReports() => Ok("Reports endpoint - to be implemented");
}
