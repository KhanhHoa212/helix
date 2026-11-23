using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Account.Queries.GetAvatarReadUrl;

/// <summary>
/// Resolves <c>/api/account/avatars/{fileName}</c> to a short-lived presigned R2 URL.
/// Image tags cannot send the bearer token, so the URL itself is the capability: its 128-bit
/// random name is only handed out through authenticated DTOs. Only a picture that is still some
/// user's current avatar resolves; a replaced or removed one returns null (404).
/// </summary>
public sealed record GetAvatarReadUrlQuery(string FileName) : IRequest<string?>;

public sealed class GetAvatarReadUrlQueryHandler : IRequestHandler<GetAvatarReadUrlQuery, string?>
{
    public static readonly TimeSpan ReadUrlLifetime = TimeSpan.FromMinutes(10);

    private readonly IApplicationDbContext _context;
    private readonly IFileStorageService _fileStorage;

    public GetAvatarReadUrlQueryHandler(IApplicationDbContext context, IFileStorageService fileStorage)
    {
        _context = context;
        _fileStorage = fileStorage;
    }

    public async Task<string?> Handle(GetAvatarReadUrlQuery request, CancellationToken cancellationToken)
    {
        if (!AccountAvatar.IsValidFileName(request.FileName))
        {
            return null;
        }

        var publicUrl = AccountAvatar.PublicUrl(request.FileName);
        var inUse = await _context.Users
            .AsNoTracking()
            .AnyAsync(u => u.AvatarUrl == publicUrl, cancellationToken);
        if (!inUse)
        {
            return null;
        }

        return await _fileStorage.GetPresignedUrlAsync(
            AccountAvatar.StorageKey(request.FileName), ReadUrlLifetime, cancellationToken);
    }
}
