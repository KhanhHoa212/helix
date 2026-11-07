using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog;

public static class CatalogLegacySelectionPolicy
{
    // Initialization only prepares the bank. Legacy retirement is a separate rollout action.
    // Legacy content stays intact so existing attempts can still be completed and reviewed.
    public static async Task<bool> PlacementRetiredAsync(IApplicationDbContext db,CancellationToken ct)
    {
        if(!await db.HasCatalogAuthoringSchemaAsync(ct)) return false;
        return await db.CatalogBanks.AsNoTracking().AnyAsync(b=>b.ManagementScope==CatalogWorkflowPolicy.SharedScope &&
            b.LegacyPlacementRetiredAt!=null && b.Bank.Type==BankType.Placement,ct);
    }
}
