using Helix.Application.Features.Users.Commands.ChangeUserRole;
using Helix.Application.Features.Users.Commands.CreateUser;
using Helix.Application.Features.Users.Commands.SetUserStatus;
using Helix.Application.Features.Users.Queries.GetUserById;
using Helix.Application.Features.Users.Queries.GetUsers;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

public record SetUserStatusRequest(UserStatus Status);

public record ChangeUserRoleRequest(UserRole Role);

[Authorize(Policy = Policies.AdminOnly)]
public class UsersController : BaseApiController
{
    private readonly IMediator _mediator;

    public UsersController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet]
    public async Task<IActionResult> GetUsers(
        [FromQuery] UserRole? role,
        [FromQuery] UserStatus? status,
        [FromQuery] string? searchTerm,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(
            new GetUsersQuery(role, status, searchTerm, pageNumber, pageSize),
            cancellationToken);

        return Ok(result);
    }

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetUserById(long id, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetUserByIdQuery(id), cancellationToken);

        return Ok(result);
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser(
        [FromBody] CreateUserCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(command, cancellationToken);

        return CreatedAtAction(nameof(GetUserById), new { id = result.Id }, result);
    }

    [HttpPatch("{id:long}/status")]
    public async Task<IActionResult> SetUserStatus(
        long id,
        [FromBody] SetUserStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(
            new SetUserStatusCommand(id, request.Status),
            cancellationToken);

        return Ok(result);
    }

    [HttpPut("{id:long}/role")]
    public async Task<IActionResult> ChangeUserRole(
        long id,
        [FromBody] ChangeUserRoleRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(
            new ChangeUserRoleCommand(id, request.Role),
            cancellationToken);

        return Ok(result);
    }
}
