using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class UsersController : BaseApiController
{
    [HttpGet]
    public IActionResult GetUsers() => Ok("Users endpoint - to be implemented");
}
