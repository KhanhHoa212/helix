using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Account.Commands.RemoveAvatar;

/// <summary>
/// Removes the signed-in user's profile picture; the app falls back to initials. An uploaded
/// picture is also deleted from R2. A Google account picture returns at the next Google sign-in.
/// </summary>
public sealed record RemoveAvatarCommand : IRequest<AccountProfileDto>, IAuditableCommand
{
    public string AuditAction => "Account.AvatarRemoved";
    public string? AuditEntityType => "User";
}

public sealed class RemoveAvatarCommandHandler : IRequestHandler<RemoveAvatarCommand, AccountProfileDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly ILogger<RemoveAvatarCommandHandler> _logger;

    public RemoveAvatarCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService fileStorage,
        ILogger<RemoveAvatarCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _logger = logger;
    }

    public async Task<AccountProfileDto> Handle(RemoveAvatarCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var user = await _context.Users
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        if (user.AvatarUrl is null)
        {
            return AccountProfileDto.From(user);
        }

        var storageKey = AccountAvatar.StorageKeyFromUrl(user.AvatarUrl);
        user.AvatarUrl = null;
        await _context.SaveChangesAsync(cancellationToken);

        if (storageKey is not null)
        {
            try
            {
                await _fileStorage.DeleteFileAsync(storageKey, CancellationToken.None);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not delete the removed avatar at {StorageKey}.", storageKey);
            }
        }

        return AccountProfileDto.From(user);
    }
}
