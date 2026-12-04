using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy.Ai;

/// <summary>What a job is asked to write. The weak points come first so the writer favours them; no score goes with them.</summary>
/// <param name="QuestionCount">The size of the session that caused the job: once it is done, the student's buffer is checked again
/// for sessions of that size.</param>
public sealed record SelfStudyAiJobParameters(string Skill, string Level, IReadOnlyList<string> FocusLabels, int QuestionCount = 5);

/// <summary>
/// Starts a background job when a student is about to run out of unseen questions. It runs after the student's own request has
/// been saved, never inside it, and nothing here can make that request fail.
/// </summary>
public static class SelfStudyAiScheduler
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <param name="unseenAtLevel">Unseen question families at the level, approved and servable drafts, as the caller counted them.</param>
    /// <param name="unseenDraftsAtLevel">Of those, the servable AI drafts.</param>
    /// <param name="questionCount">The size of the session behind the request, kept with the job.</param>
    public static async Task<SelfStudyAiDecision> TryQueueAsync(IApplicationDbContext db, SelfStudyAiPolicy policy, ISelfStudyAiQueue queue,
        long studentId, string skill, string level, int unseenAtLevel, int unseenDraftsAtLevel, IReadOnlyCollection<int> areaIds,
        IReadOnlyList<string> focusLabels, DateTimeOffset now, CancellationToken cancellationToken, int questionCount = 5)
    {
        if (!policy.Enabled) return SelfStudyAiDecision.Disabled;
        if (!policy.Writes(skill, level)) return SelfStudyAiDecision.NotWritten;
        if (SelfStudyAiPlanner.Enough(policy, unseenAtLevel, unseenDraftsAtLevel)) return SelfStudyAiDecision.Enough;

        var state = await SelfStudyAiData.CellStateAsync(db, studentId, skill, level, areaIds, unseenAtLevel, now, cancellationToken)
            with { UnseenDraftsAtLevel = unseenDraftsAtLevel };
        var decision = SelfStudyAiPlanner.Decide(policy, skill, level, state, now);
        if (decision != SelfStudyAiDecision.Queue) return decision;

        long? jobId = null;
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            await ExpireDeadJobsAsync(db, now, token);
            // Again under the lock: two students of the same level may get here together.
            var cell = SelfStudyAiData.CellPrefix(skill, level);
            if (await db.ContentJobs.AnyAsync(j => j.Kind == SelfStudyAiNames.JobKind && (j.Status == "Queued" || j.Status == "Processing") &&
                                                   j.LeaseUntil > now && j.IdempotencyKey != null && j.IdempotencyKey.StartsWith(cell), token))
                return;
            var bank = await CatalogAuthoringAccess.BankAsync(db, BankType.Practice, token);
            var job = new ContentJob
            {
                Kind = SelfStudyAiNames.JobKind,
                RequestedBy = studentId,
                BankId = bank.BankId,
                Status = "Queued",
                ParametersJson = JsonSerializer.Serialize(
                    new SelfStudyAiJobParameters(skill, level, focusLabels.Take(10).ToList(), Math.Clamp(questionCount, 1, 20)), Json),
                IdempotencyKey = SelfStudyAiData.NewJobKey(skill, level),
                LeaseUntil = now + policy.JobTimeout,
                CreatedAt = now,
                UpdatedAt = now,
            };
            db.ContentJobs.Add(job);
            await db.SaveChangesAsync(token);
            jobId = job.Id;
        }, cancellationToken);

        if (jobId is not { } id) return SelfStudyAiDecision.Busy;
        queue.Enqueue(id);
        return SelfStudyAiDecision.Queue;
    }

    /// <summary>Jobs whose lease ran out (the API stopped while they ran) are closed, so they neither block nor count.</summary>
    public static async Task ExpireDeadJobsAsync(IApplicationDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var dead = await db.ContentJobs.Where(j => j.Kind == SelfStudyAiNames.JobKind && (j.Status == "Queued" || j.Status == "Processing") &&
                                                   j.LeaseUntil != null && j.LeaseUntil <= now)
            .ToListAsync(cancellationToken);
        foreach (var job in dead)
        {
            job.Status = "Failed";
            job.ErrorCode = SelfStudyAiNames.LeaseExpired;
            job.FinishedAt = now;
            job.UpdatedAt = now;
        }
        if (dead.Count > 0) await db.SaveChangesAsync(cancellationToken);
    }

    public static SelfStudyAiJobParameters? Read(string json)
    {
        try { return JsonSerializer.Deserialize<SelfStudyAiJobParameters>(json, Json); }
        catch (JsonException) { return null; }
    }
}
