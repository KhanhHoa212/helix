using System.Security.Cryptography;
using System.Text;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments;

internal sealed record BatchEnrollmentPlan(List<long> Candidates, List<long> ToEnroll, int ActiveCount, string Version)
{
    public int AlreadyEnrolled => Candidates.Count - ToEnroll.Count;

    public static async Task<BatchEnrollmentPlan> BuildAsync(IApplicationDbContext db, ImportBatch batch,
        Class target, IReadOnlyList<long>? subset, CancellationToken token)
    {
        var created = batch.Rows.Where(row => row.CreatedUserId.HasValue).Select(row => row.CreatedUserId!.Value).ToList();
        var emails = batch.Rows.Where(row => !row.CreatedUserId.HasValue)
            .Select(row => row.Email.Trim().ToLowerInvariant()).Distinct().ToList();
        var candidates = await db.Users.AsNoTracking().Where(user => user.Role == UserRole.Student
            && (created.Contains(user.Id) || emails.Contains(user.Email.ToLower())))
            .Select(user => user.Id).Distinct().OrderBy(id => id).ToListAsync(token);
        if (subset is { Count: > 0 }) candidates = candidates.Intersect(subset).ToList();
        var active = target.Enrollments.Where(e => e.Status == EnrollmentStatus.Active)
            .Select(e => e.StudentId).Distinct().OrderBy(id => id).ToList();
        var toEnroll = candidates.Except(active).ToList();
        var snapshot = $"{batch.Id}|{batch.UpdatedAt:O}|{target.Id}|{target.UpdatedAt:O}|{target.Capacity}|{string.Join(',', candidates)}|{string.Join(',', active)}";
        var version = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(snapshot)));
        return new(candidates, toEnroll, active.Count, version);
    }
}
