using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog;

internal static class CatalogAuthoringAccess
{
    internal static async Task<AuthenticatedActor> RequireAsync(IApplicationDbContext db,
        ICurrentUserService user, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(db, user, token);
        CatalogWorkflowPolicy.RequireCoordinator(actor);
        if (!await db.HasCatalogAuthoringSchemaAsync(token))
            throw new ConflictException("The question catalog database upgrade has not been deployed. Existing assessments are unchanged.", "CATALOG_SCHEMA_REQUIRED");
        return actor;
    }

    internal static async Task<CatalogBank> BankAsync(IApplicationDbContext db, BankType type,
        CancellationToken token)
    {
        if (type is not (BankType.Placement or BankType.Practice))
            throw new ValidationException("Bank", "Choose the Placement or Self-study catalog.");
        return await db.CatalogBanks.Include(x => x.Bank)
            .Where(x => x.ManagementScope == CatalogWorkflowPolicy.SharedScope &&
                x.Status == "Active" && x.Bank.Type == type)
            .SingleOrDefaultAsync(token)
            ?? throw new ConflictException("Initialize the shared question catalogs before adding content.", "CATALOG_INITIALIZATION_REQUIRED");
    }
}
