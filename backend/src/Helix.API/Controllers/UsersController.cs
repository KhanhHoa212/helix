using Helix.Application.Features.Users.Commands.BulkImportUsers;
using Helix.Application.Features.Users.Commands.ChangeUserRole;
using Helix.Application.Features.Users.Commands.CreateUser;
using Helix.Application.Features.Users.Commands.ResendActivationEmail;
using Helix.Application.Features.Users.Commands.SetUserStatus;
using Helix.Application.Features.Users.Commands.UnlinkGoogleAccount;
using Helix.Application.Features.Users.Commands.UpdateUser;
using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using Helix.Application.Features.Users.Queries.GetUserById;
using Helix.Application.Features.Users.Queries.GetUserSummary;
using Helix.Application.Features.Users.Queries.GetUsers;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

public record SetUserStatusRequest(UserStatus Status);

public record ChangeUserRoleRequest(UserRole Role);

public record UpdateUserRequest(
    string FullName,
    string? Phone,
    UserRole Role,
    UserStatus Status
);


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
        [FromQuery] DateTimeOffset? createdFrom,
        [FromQuery] DateTimeOffset? createdTo,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _mediator.Send(
            new GetUsersQuery(role, status, searchTerm, createdFrom, createdTo, pageNumber, pageSize),
            cancellationToken);

        return Ok(result);
    }


    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetUserById(long id, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetUserByIdQuery(id), cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Single-shot dashboard counters (one GROUP BY query). Keeps the admin
    /// overview at one HTTP request instead of one per counter (N+1).
    /// </summary>
    [HttpGet("summary")]
    public async Task<IActionResult> GetUserSummary(CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetUserSummaryQuery(), cancellationToken);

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

    [HttpPut("{id:long}")]
    public async Task<IActionResult> UpdateUser(
        long id,
        [FromBody] UpdateUserRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(
            new UpdateUserCommand(id, request.FullName, request.Phone, request.Role, request.Status),
            cancellationToken);

        return Ok(result);
    }

    // ────────────────────────────────────────────────────────────────
    //  Bulk Import endpoints
    // ────────────────────────────────────────────────────────────────

    /// <summary>
    /// Downloads the .xlsx template file for bulk student import.
    /// </summary>
    [HttpGet("import/template")]
    [EnableRateLimiting(RateLimitingPolicies.ImportFile)]
    public async Task<IActionResult> DownloadImportTemplate(CancellationToken cancellationToken, [FromQuery] string? language = null)
    {
        var result = await _mediator.Send(new GenerateImportTemplateQuery(RequiresApproval: false, Language: language), cancellationToken);

        return File(result.FileBytes, result.ContentType, result.FileName);
    }

    /// <summary>
    /// Validates an uploaded .xlsx file and returns a row-by-row preview
    /// with error details. No accounts are created at this stage.
    /// </summary>
    [HttpPost("import/validate")]
    [EnableRateLimiting(RateLimitingPolicies.ImportFile)]
    [RequestSizeLimit(5 * 1024 * 1024)] // 5 MB
    public async Task<IActionResult> ValidateImportFile(
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new { success = false, message = "No file uploaded." });
        }

        var extension = Path.GetExtension(file.FileName);
        if (!string.Equals(extension, ".xlsx", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { success = false, message = "Only .xlsx files are accepted. Please use the provided template." });
        }

        using var stream = file.OpenReadStream();
        var result = await _mediator.Send(new ValidateBulkImportQuery(stream), cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Creates student accounts from a list of validated rows.
    /// Each student receives an activation email to set their password.
    /// </summary>
    [HttpPost("import/confirm")]
    [EnableRateLimiting(RateLimitingPolicies.ImportWrite)]
    public async Task<IActionResult> ConfirmImport(
        [FromBody] BulkImportUsersCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(command, cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Generates a new 72-hour activation token and resends the activation email to a pending user.
    /// </summary>
    [HttpPost("{id:long}/resend-activation")]
    public async Task<IActionResult> ResendActivationEmail(
        long id,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new ResendActivationEmailCommand(id), cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Removes the Google identity bound to the account; the next Google sign-in binds afresh.
    /// </summary>
    [HttpDelete("{id:long}/google-link")]
    public async Task<IActionResult> UnlinkGoogleAccount(
        long id,
        CancellationToken cancellationToken)
    {
        await _mediator.Send(new UnlinkGoogleAccountCommand(id), cancellationToken);
        return NoContent();
    }
}
