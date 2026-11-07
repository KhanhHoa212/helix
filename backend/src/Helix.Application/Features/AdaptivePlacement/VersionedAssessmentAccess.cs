using Helix.Application.Contracts.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AdaptivePlacement;

internal static class VersionedAssessmentAccess
{
    internal static async Task RequireLegacyAssessmentAsync(IApplicationDbContext db,long assessment,CancellationToken ct)
    {
        if(await db.HasCatalogAuthoringSchemaAsync(ct) && await db.AssessmentDeliveryConfigs.AsNoTracking().AnyAsync(c=>c.AssessmentId==assessment,ct))
            throw AdaptivePlacementPolicy.Error("ADAPTIVE_ATTEMPT_REQUIRED");
    }
    internal static async Task RequireLegacyAttemptAsync(IApplicationDbContext db,long attempt,CancellationToken ct)
    {
        if(await db.HasCatalogAuthoringSchemaAsync(ct) && await db.AttemptDeliverySnapshots.AsNoTracking().AnyAsync(c=>c.AttemptId==attempt,ct))
            throw AdaptivePlacementPolicy.Error("ADAPTIVE_ATTEMPT_REQUIRED");
    }
}
