using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using MediatR;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Account.Commands.UploadAvatar;

/// <summary>
/// Replaces the signed-in user's profile picture. The image is recognised from its bytes,
/// stripped of metadata (EXIF/GPS) and stored under <c>profile/avatar/</c> in R2.
/// </summary>
public sealed record UploadAvatarCommand(Stream Content, long Length) : IRequest<AccountProfileDto>, IAuditableCommand
{
    public string AuditAction => "Account.AvatarUpdated";
    public string? AuditEntityType => "User";
}

public sealed class UploadAvatarCommandValidator : AbstractValidator<UploadAvatarCommand>
{
    public UploadAvatarCommandValidator()
    {
        RuleFor(x => x.Content).NotNull().WithMessage("File is required.");
        RuleFor(x => x.Length)
            .GreaterThan(0).WithMessage("File is required.")
            .LessThanOrEqualTo(AccountAvatar.MaxBytes)
            .WithMessage($"Profile picture must be at most {AccountAvatar.MaxBytes / (1024 * 1024)} MB.");
    }
}

public sealed class UploadAvatarCommandHandler : IRequestHandler<UploadAvatarCommand, AccountProfileDto>
{
    public const string InvalidImageMessage = "Profile picture must be a valid JPEG, PNG or WebP image.";

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IProfileAvatarStorage _avatarStorage;
    private readonly IFileStorageService _fileStorage;
    private readonly ILogger<UploadAvatarCommandHandler> _logger;

    public UploadAvatarCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IProfileAvatarStorage avatarStorage,
        IFileStorageService fileStorage,
        ILogger<UploadAvatarCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _avatarStorage = avatarStorage;
        _fileStorage = fileStorage;
        _logger = logger;
    }

    public async Task<AccountProfileDto> Handle(UploadAvatarCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var bytes = await ReadBoundedAsync(request.Content, AccountAvatar.MaxBytes, cancellationToken);
        var image = AvatarImageSanitizer.Sanitize(bytes)
            ?? throw new ValidationException("File", InvalidImageMessage, AccountConflictCodes.InvalidAvatarImage);

        var user = await _context.Users
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        var fileName = AccountAvatar.NewFileName(image.Format);
        var storageKey = AccountAvatar.StorageKey(fileName);
        using (var content = new MemoryStream(image.Content, writable: false))
        {
            await _avatarStorage.UploadAvatarAsync(content, storageKey, image.Format.ContentType, cancellationToken);
        }

        var previousKey = AccountAvatar.StorageKeyFromUrl(user.AvatarUrl);
        user.AvatarUrl = AccountAvatar.PublicUrl(fileName);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await TryDeleteAsync(storageKey, "the new avatar after a failed save");
            throw;
        }

        if (previousKey is not null)
        {
            await TryDeleteAsync(previousKey, "the replaced avatar");
        }

        return AccountProfileDto.From(user);
    }

    private async Task TryDeleteAsync(string storageKey, string what)
    {
        try
        {
            // Not tied to the request: a client disconnecting must not leave an orphan object.
            await _fileStorage.DeleteFileAsync(storageKey, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not delete {What} at {StorageKey}.", what, storageKey);
        }
    }

    private static async Task<byte[]> ReadBoundedAsync(Stream content, long maxBytes, CancellationToken cancellationToken)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await content.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + read > maxBytes)
            {
                throw new ValidationException("File",
                    $"Profile picture must be at most {maxBytes / (1024 * 1024)} MB.", AccountConflictCodes.AvatarTooLarge);
            }

            buffer.Write(chunk, 0, read);
        }

        return buffer.ToArray();
    }
}
