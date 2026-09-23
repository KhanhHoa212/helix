using System.Security.Cryptography;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Users.Commands.ResendActivationEmail;

public class ResendActivationEmailCommandHandler : IRequestHandler<ResendActivationEmailCommand, ResendActivationEmailResultDto>
{
    private const int ActivationTokenExpiryHours = 72;

    private readonly IApplicationDbContext _context;
    private readonly IEmailService _emailService;
    private readonly IAuditScope _auditScope;
    private readonly IAppUrlService _appUrlService;
    private readonly ILogger<ResendActivationEmailCommandHandler> _logger;

    public ResendActivationEmailCommandHandler(
        IApplicationDbContext context,
        IEmailService emailService,
        IAuditScope auditScope,
        IAppUrlService appUrlService,
        ILogger<ResendActivationEmailCommandHandler> logger)
    {
        _context = context;
        _emailService = emailService;
        _auditScope = auditScope;
        _appUrlService = appUrlService;
        _logger = logger;
    }

    public async Task<ResendActivationEmailResultDto> Handle(
        ResendActivationEmailCommand request,
        CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == request.UserId, cancellationToken);

        if (user is null)
        {
            throw new NotFoundException(nameof(User), request.UserId);
        }

        if (user.Status != UserStatus.Pending)
        {
            throw new ConflictException(
                $"Only pending users awaiting activation can receive a new activation email. This account is currently {user.Status}.");
        }

        var newToken = GenerateActivationToken();
        var expiresAt = DateTimeOffset.UtcNow.AddHours(ActivationTokenExpiryHours);

        user.ActivationToken = newToken;
        user.ActivationTokenExpiresAt = expiresAt;

        // Enrich BEFORE SaveChanges so the details commit atomically with the
        // user + audit rows (no second roundtrip). Enriching after the save
        // would only mutate the in-memory row and silently lose the details.
        _auditScope.Enrich(
            user.Id.ToString(),
            $"Action: Resend activation email\nEmail: {user.Email}\nExpiresAt: {expiresAt:dd/MM/yyyy HH:mm}");

        await _context.SaveChangesAsync(cancellationToken);

        // ── Dispatch email (best-effort, does not fail the transaction) ──
        var emailSent = true;
        try
        {
            var activationUrl = _appUrlService.GetActivationUrl(newToken);
            var (subject, body) = EmailTemplates.AccountActivation(
                user.FullName, user.Email, activationUrl);

            await _emailService.SendEmailAsync(user.Email, subject, body, cancellationToken);
        }
        catch (Exception ex)
        {
            emailSent = false;
            _logger.LogWarning(ex,
                "Resent activation email failed for user {UserId} ({Email}).",
                user.Id, user.Email);
        }

        return new ResendActivationEmailResultDto(user.Id, user.Email, expiresAt, emailSent);
    }

    private static string GenerateActivationToken()
    {
        var bytes = new byte[32];
        RandomNumberGenerator.Fill(bytes);
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
