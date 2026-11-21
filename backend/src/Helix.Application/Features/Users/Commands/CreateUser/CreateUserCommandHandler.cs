using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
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
    private readonly IEmailService _emailService;
    private readonly IAuditScope _auditScope;
    private readonly ILogger<CreateUserCommandHandler> _logger;
    private readonly IAppUrlService _appUrlService;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly IDateTimeService _clock;

    public CreateUserCommandHandler(
        IApplicationDbContext context,
        IIdentityService identityService,
        IEmailService emailService,
        IAuditScope auditScope,
        ILogger<CreateUserCommandHandler> logger,
        IAppUrlService appUrlService,
        IOutboxEmailProcessor outboxProcessor,
        IDateTimeService clock)
    {
        _context = context;
        _identityService = identityService;
        _emailService = emailService;
        _auditScope = auditScope;
        _logger = logger;
        _appUrlService = appUrlService;
        _outboxProcessor = outboxProcessor;
        _clock = clock;
    }

    public async Task<UserDto> Handle(CreateUserCommand request, CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();

        var emailExists = await _context.Users
            .AnyAsync(u => u.Email.ToLower() == email, cancellationToken);
        if (emailExists)
        {
            throw new ConflictException($"Email '{email}' is already registered.", UserConflictCodes.EmailExists);
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var isInvite = string.IsNullOrWhiteSpace(request.Password);
        string? activationToken = null; // raw: only for the emailed link
        string? activationTokenHash = null;
        DateTimeOffset? activationTokenExpiresAt = null;
        string? passwordHash = null;

        if (isInvite)
        {
            (activationToken, activationTokenHash) = OneTimeToken.Create();
            activationTokenExpiresAt = now.Add(OneTimeToken.ActivationLifetime);
        }
        else
        {
            passwordHash = _identityService.HashPassword(request.Password!);
        }

        var user = new User
        {
            FullName = request.FullName.Trim(),
            Email = email,
            PasswordHash = passwordHash,
            Role = request.Role,
            Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim(),
            Status = isInvite ? UserStatus.Pending : UserStatus.Active,
            ActivationToken = activationTokenHash,
            ActivationTokenExpiresAt = activationTokenExpiresAt
        };

        _context.Users.Add(user);

        // Invite (Pending) chưa welcome ở đây — chờ SetupPassword kích hoạt
        // mới welcome để tránh spam notification (thống nhất với Bulk/Approve).
        if (!isInvite)
        {
            var welcomeLink = user.Role switch
            {
                UserRole.Student => "/student",
                UserRole.Mentor => "/mentor",
                UserRole.Coordinator => "/coordinator",
                UserRole.Admin => "/admin",
                UserRole.HopeSchoolRepresentative => "/hope-school-rep",
                _ => "/"
            };

            _context.Notifications?.Add(new Notification
            {
                User = user,
                Type = NotificationType.System,
                Title = "Chào mừng bạn đến với HELIX!",
                Content = $"Xin chào {user.FullName}, tài khoản {user.Role} của bạn đã được tạo thành công trên hệ thống HELIX.",
                LinkUrl = welcomeLink,
                CreatedAt = now,
                IsRead = false
            });
        }

        // Chuẩn bị mail + outbox job TRƯỚC SaveChanges để Users + Outbox
        // commit nguyên tử trong 1 transaction (transactional outbox).
        string subject;
        string body;
        if (isInvite)
        {
            var activationUrl = _appUrlService.GetActivationUrl(activationToken!);
            (subject, body) = EmailTemplates.AccountActivation(
                user.FullName, user.Email, activationUrl, user.Role.ToString());
        }
        else
        {
            (subject, body) = EmailTemplates.AccountCreated(user.FullName, user.Role.ToString());
        }

        if (_context.OutboxEmailJobs != null)
        {
            _context.OutboxEmailJobs.Add(new OutboxEmailJob
            {
                ToEmail = user.Email,
                Subject = subject,
                Body = body,
                ExpiresAt = activationTokenExpiresAt, // invite link; null for the welcome email
                Status = OutboxEmailStatus.Pending,
                CreatedAt = now,
                UpdatedAt = now
            });
        }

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

        if (_context.OutboxEmailJobs != null)
        {
            _outboxProcessor.Trigger();
        }
        else
        {
            // Best-effort direct account email for tests or configurations without Outbox
            try
            {
                await _emailService.SendEmailAsync(user.Email, subject, body, cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Welcome email failed for created user {UserId}.", user.Id);
            }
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
