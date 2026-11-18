using Helix.Application.Features.AiPractice.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;

// Two requests write the same student's AI memory at the same moment, against a real PostgreSQL database:
// a changed row (the UpdatedAt concurrency token) and a first write that races to create the row (unique student id).
internal static class NativeAiMemoryAcceptance
{
    internal static async Task RunAsync(Func<ApplicationDbContext> open)
    {
        var start = DateTimeOffset.UtcNow;
        var suffix = Guid.NewGuid().ToString("N")[..8];

        // A student who already has memory, with data a retried write must not drop.
        long studentWithMemory;
        await using (var db = open())
        {
            var user = new User { FullName = "Memory learner", Email = $"memory-{suffix}@example.test", Role = UserRole.Student, Status = UserStatus.Active };
            db.Users.Add(user);
            await db.SaveChangesAsync();
            db.StudentAiMemories.Add(new StudentAiMemory
            {
                StudentId = user.Id,
                LearningMemoryJson = "{\"activeWeaknesses\":[\"pronunciation\"],\"speakingMarker\":\"retained\"}",
                CreatedAt = start, UpdatedAt = start
            });
            await db.SaveChangesAsync();
            studentWithMemory = user.Id;
        }

        // 1. The row exists. Both requests load it; A saves first, so B's save conflicts and is applied on A's result.
        await using (var a = open())
        await using (var b = open())
        {
            var rowA = await StudentAiMemoryStore.GetOrCreateAsync(a, studentWithMemory, start, default);
            var rowB = await StudentAiMemoryStore.GetOrCreateAsync(b, studentWithMemory, start, default);
            Require(rowA.Id != 0 && rowB.Id != 0 && rowA.Id == rowB.Id, "Both requests must start from the same saved row.");

            AddWeakness(rowA, "from request A", start.AddSeconds(1));
            await StudentAiMemoryStore.SaveAsync(a, rowA, r => AddWeakness(r, "from request A", start.AddSeconds(1)), default);

            var reapplied = 0;
            AddWeakness(rowB, "from request B", start.AddSeconds(2));
            await StudentAiMemoryStore.SaveAsync(b, rowB, r => { reapplied++; AddWeakness(r, "from request B", start.AddSeconds(2)); }, default);
            Require(reapplied == 1, $"The conflicting request should be reapplied exactly once, was {reapplied}.");
        }
        await using (var check = open())
        {
            var json = (await check.StudentAiMemories.AsNoTracking().SingleAsync(m => m.StudentId == studentWithMemory)).LearningMemoryJson;
            Require(json.Contains("from request A", StringComparison.Ordinal) && json.Contains("from request B", StringComparison.Ordinal),
                "A concurrent memory write was lost: " + json);
            Require(json.Contains("pronunciation", StringComparison.Ordinal) && json.Contains("speakingMarker", StringComparison.Ordinal),
                "The retry dropped data that was already saved: " + json);
        }

        // 2. The student has no row yet. Both requests build a new one; the second insert hits the unique student id.
        long fresh;
        await using (var db = open())
        {
            var user = new User { FullName = "Memory race learner", Email = $"memory-race-{suffix}@example.test", Role = UserRole.Student, Status = UserStatus.Active };
            db.Users.Add(user);
            await db.SaveChangesAsync();
            fresh = user.Id;
        }
        await using (var a = open())
        await using (var b = open())
        {
            var created = await StudentAiMemoryStore.GetOrCreateAsync(a, fresh, start, default);
            var racing = await StudentAiMemoryStore.GetOrCreateAsync(b, fresh, start, default);
            Require(created.Id == 0 && racing.Id == 0, "Neither request should have a saved row yet.");

            AddWeakness(created, "created by A", start.AddSeconds(3));
            await StudentAiMemoryStore.SaveAsync(a, created, r => AddWeakness(r, "created by A", start.AddSeconds(3)), default);

            var reapplied = 0;
            AddWeakness(racing, "created by B", start.AddSeconds(4));
            await StudentAiMemoryStore.SaveAsync(b, racing, r => { reapplied++; AddWeakness(r, "created by B", start.AddSeconds(4)); }, default);
            Require(reapplied == 1, $"The request that lost the creation race should be reapplied once, was {reapplied}.");
        }
        await using (var check = open())
        {
            var rows = await check.StudentAiMemories.AsNoTracking().Where(m => m.StudentId == fresh).ToListAsync();
            Require(rows.Count == 1, $"Expected one memory row for the student, found {rows.Count}.");
            Require(rows[0].LearningMemoryJson.Contains("created by A", StringComparison.Ordinal) && rows[0].LearningMemoryJson.Contains("created by B", StringComparison.Ordinal),
                "The request that lost the creation race lost its change: " + rows[0].LearningMemoryJson);
        }

        Console.WriteLine("PASS: concurrent AI memory writes on PostgreSQL 17 keep both changes (changed row retried; first-write creation race resolved to one row).");
    }

    // Mirrors what a handler's reapply does: rebuild this request's change on the row as it is now, and set UpdatedAt.
    private static void AddWeakness(StudentAiMemory row, string text, DateTimeOffset at)
    {
        var node = JsonNode.Parse(string.IsNullOrWhiteSpace(row.LearningMemoryJson) ? "{}" : row.LearningMemoryJson)!.AsObject();
        if (node["activeWeaknesses"] is JsonArray existing) existing.Add(text);
        else node["activeWeaknesses"] = new JsonArray(text);
        row.LearningMemoryJson = node.ToJsonString();
        row.UpdatedAt = at;
    }

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
