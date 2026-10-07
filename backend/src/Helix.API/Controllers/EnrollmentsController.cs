using Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;
using Helix.Application.Features.Enrollments.Commands.TransferStudent;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class EnrollmentsController : BaseApiController
{
    private readonly ISender _sender;

    public EnrollmentsController(ISender sender) => _sender = sender;

    [HttpPost("transfer")]
    [Authorize(Policy = Policies.CoordinatorOrAbove)]
    public async Task<IActionResult> Transfer(TransferStudentCommand command, CancellationToken cancellationToken)
    {
        await _sender.Send(command, cancellationToken);
        return NoContent();
    }

    [HttpGet]
    [Authorize(Policy = Policies.MentorOrAbove)]
    public async Task<IActionResult> GetEnrollments(
        [FromQuery] long classId,
        [FromQuery] EnrollmentStatus? status,
        [FromQuery] string? search,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _sender.Send(
            new GetClassEnrollmentsQuery(classId, pageNumber, pageSize, status, search),
            cancellationToken);
        return Ok(result);
    }
}
