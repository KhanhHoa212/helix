using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials;

public static class MaterialLibraryAccess
{
    public static long Owner(AuthenticatedActor actor, bool shared, bool write)
    {
        if (shared && (actor.Role == UserRole.Coordinator || !write && actor.Role == UserRole.Mentor))
            return 0;
        if (!shared && actor.Role == UserRole.Mentor)
            return actor.Id;
        throw new ForbiddenAccessException("You do not have access to this material library.");
    }

    public static string NormalizeName(string name) => name.Trim().Normalize(NormalizationForm.FormKC).ToUpperInvariant();

    public static async Task RequireFolderAsync(IApplicationDbContext context, long? folderId, long owner,
        CancellationToken cancellationToken)
    {
        if (folderId.HasValue && !await context.MaterialFolders.AsNoTracking()
                .AnyAsync(x => x.Id == folderId && x.LibraryOwnerId == owner, cancellationToken))
            throw new NotFoundException(nameof(MaterialFolder), folderId.Value);
    }
}
