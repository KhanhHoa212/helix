using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class MaterialsController : BaseApiController
{
    [HttpGet]
    public IActionResult GetMaterials() => Ok("Materials endpoint - to be implemented");
}
