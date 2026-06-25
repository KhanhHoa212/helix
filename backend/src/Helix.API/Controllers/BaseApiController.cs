using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public abstract class BaseApiController : ControllerBase
{
}
