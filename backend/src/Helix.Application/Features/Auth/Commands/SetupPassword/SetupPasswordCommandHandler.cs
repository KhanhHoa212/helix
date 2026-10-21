using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Commands.SetupPassword;

public class SetupPasswordCommandHandler : IRequestHandler<SetupPasswordCommand, SetupPasswordResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IIdentityService _identityService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<SetupPasswordCommandHandler> _logger;

    public SetupPasswordCommandHandler(
        IApplicationDbContext context,
        IIdentityService identityService,
        IDateTimeService clock,
        ILogger<SetupPasswordCommandHandler> logger)
    {
        _context = context;
        _identityService = identityService;
        _clock = clock;
        _logger = logger;
    }

    public async Task<SetupPasswordResult> Handle(
        SetupPasswordCommand request,
        CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.ActivationToken == request.Token, cancellationToken);

        if (user is null)
        {
            // Vague error — do not reveal whether the token ever existed (BR-04).
            return new SetupPasswordResult(false, "Invalid or expired activation link. Please contact your administrator.");
        }

        var nowUtc = DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc);
        var nowOffset = new DateTimeOffset(nowUtc);

        // ── Token expiry check ────────────────────────────────────────
        if (!user.ActivationTokenExpiresAt.HasValue ||
            user.ActivationTokenExpiresAt.Value < nowOffset)
        {
            return new SetupPasswordResult(false, "This activation link has expired. Please contact your administrator to receive a new link.");
        }

        // ── Already activated (single-use guard, BR-03) ───────────────
        if (user.Status == UserStatus.Active && user.PasswordHash is not null)
        {
            // Consume the token to prevent replay.
            user.ActivationToken = null;
            user.ActivationTokenExpiresAt = null;
            await _context.SaveChangesAsync(cancellationToken);
            return new SetupPasswordResult(false, "This account has already been activated. Please log in with your password.");
        }

        // ── Atomic single-use consume & activate (BR-03) ─────────────
        // The conditional UPDATE inside ConsumeActivationTokenAsync is the gate: two
        // concurrent submissions with the same link can only activate the account once.
        var consumed = await _context.ConsumeActivationTokenAsync(
            request.Token,
            _identityService.HashPassword(request.Password),
            nowOffset,
            cancellationToken);

        if (!consumed)
        {
            _logger.LogWarning(
                "Activation token for user {UserId} could not be consumed (already used or expired concurrently).",
                user.Id);

            return new SetupPasswordResult(
                false,
                "Invalid or expired activation link. Please contact your administrator.");
        }

        var welcomeLink = user.Role switch
        {
            UserRole.Student => "/student",
            UserRole.Mentor => "/mentor",
            UserRole.Coordinator => "/coordinator",
            UserRole.Admin => "/admin",
            UserRole.HopeSchoolRepresentative => "/hope-school-rep",
            _ => "/"
        };

        _context.Notifications.Add(new Notification
        {
            UserId = user.Id,
            Type = NotificationType.System,
            Title = "Chào mừng bạn đến với HELIX!",
            Content = $"Xin chào {user.FullName}, tài khoản của bạn đã được kích hoạt thành công. Hãy bắt đầu hành trình học tập ngay hôm nay!",
            LinkUrl = welcomeLink,
            CreatedAt = nowOffset,
            IsRead = false
        });

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "User {UserId} ({Email}) activated their account via activation token.",
            user.Id, user.Email);

        return new SetupPasswordResult(true, "Your password has been set successfully. You can now log in.");
    }
}
