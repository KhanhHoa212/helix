using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.Recommendations;

/// <summary>What the self-study bank holds. The filter is the one a session can really be served from, so the planner never offers a
/// skill the database would then refuse to deliver.</summary>
public static class SelfStudyCatalog
{
    /// <summary>
    /// Approved question sets a self-study session can use: current, sealed, in an active practice bank, every question approved and
    /// eligible, objectively graded, and none reserved for placement (<c>ProtectedPurpose</c> other than "None"). Placement questions
    /// must never be practised on. Sets whose questions span several skills are left out: a session is about one skill.
    /// </summary>
    public static IQueryable<Domain.Entities.QuestionSetVersion> UsableSets(IApplicationDbContext db) =>
        db.QuestionSetVersions.AsNoTracking().Where(set =>
            set.DeletedAt == null && set.ReviewStatus == "Approved" && set.EligibilityStatus == "Eligible" &&
            set.IsCurrentForSelection && set.SealedAt != null && set.Items.Any() &&
            db.CatalogBanks.Any(bank => bank.BankId == set.BankId && bank.Status == "Active" && bank.Bank.Type == BankType.Practice) &&
            !set.Items.Any(item => item.QuestionVersion.DeletedAt != null || item.QuestionVersion.ReviewStatus != "Approved" ||
                item.QuestionVersion.EligibilityStatus != "Eligible" || item.QuestionVersion.SealedAt == null ||
                (item.QuestionVersion.Type != "SingleChoice" && item.QuestionVersion.Type != "MultipleChoice") ||
                item.QuestionVersion.GradingPolicyVersion != "objective-v1" || item.QuestionVersion.Family.ProtectedPurpose != "None") &&
            set.Items.Min(item => item.QuestionVersion.SkillAreaId) == set.Items.Max(item => item.QuestionVersion.SkillAreaId));

    /// <summary>How many usable sets there are for each skill area, by its id. One grouped query.</summary>
    public static async Task<Dictionary<int, int>> SetCountsBySkillAreaAsync(IApplicationDbContext db, CancellationToken cancellationToken) =>
        await UsableSets(db)
            .GroupBy(set => set.Items.Min(item => item.QuestionVersion.SkillAreaId))
            .Select(group => new { SkillAreaId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(row => row.SkillAreaId, row => row.Count, cancellationToken);
}
