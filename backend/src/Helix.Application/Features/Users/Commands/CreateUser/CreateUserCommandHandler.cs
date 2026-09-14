using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Users.Commands.CreateUser;

public class CreateUserCommandHandler : IRequestHandler<CreateUserCommand, UserDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IIdentityService _identityService;
    private readonly IAuditScope _auditScope;
    private readonly ILogger<CreateUserCommandHandler> _logger;

    public CreateUserCommandHandler(
        IApplicationDbContext context,
        IIdentityService identityService,
        IAuditScope auditScope,
        ILogger<CreateUserCommandHandler> logger)
    {
        _context = context;
        _identityService = identityService;
        _auditScope = auditScope;
        _logger = logger;
    }

    public async Task<UserDto> Handle(CreateUserCommand request, CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();

        var emailExists = await _context.Users
            .AnyAsync(u => u.Email.ToLower() == email, cancellationToken);
        if (emailExists)
        {
            throw new ConflictException($"Email '{email}' is already registered.");
        }

        var user = new User
        {
            FullName = request.FullName.Trim(),
            Email = email,
            PasswordHash = _identityService.HashPassword(request.Password),
            Role = request.Role,
            Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim(),
            Status = UserStatus.Active
        };

        _context.Users.Add(user);
        await _context.SaveChangesAsync(cancellationToken);

        // Identity key exists only AFTER the insert: backfill the pending audit row
        // (created pre-handler by AuditBehavior) so creates are traceable like updates.
        // Best-effort by design — the account already exists at this point, so a failing
        // audit UPDATE must never turn this into a 500. Serilog keeps the fallback record.
        _auditScope.Enrich(
            user.Id.ToString(),
            $"Email: {user.Email}\nRole: {user.Role}\nPhone: {user.Phone ?? "-"}\nStatus: {user.Status}");
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Audit enrichment failed for created user {UserId}.", user.Id);
        }

        return new UserDto(
            user.Id,
            user.FullName,
            user.Email,
            user.Phone,
            user.Role,
            user.Status,
            user.AvatarUrl,
            user.CreatedAt,
            user.UpdatedAt);
    }
}
