using Helix.Application.Contracts.Services;
using Helix.Application.Features.ProficiencySummary;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;


internal static partial class NativeAdaptivePlacementAcceptance
{
    /// <summary>
    /// The proficiency summary on PostgreSQL (docs/development/proficiency-profile-plan.md, PP5): a summary is stored once per student and
    /// language, a current one is not asked for again, and of two requests at once only one reaches the provider. Run for a student who
    /// just finished a test. Skipped while the database has no summary table (its migration not in this build).
    /// </summary>
    private static async Task CheckProficiencySummaryAsync(Func<ApplicationDbContext> open, ICurrentUserService student, long studentId)
    {
        await using (var probe = open())
            if (!await probe.HasProficiencySummarySchemaAsync())
            {
                Console.WriteLine("SKIP proficiency summary: the database has no student_proficiency_summaries table in this build.");
                return;
            }

        var provider = new CountingSummaryProvider();
        ProficiencySummaryView view;
        await using (var db = open())
            view = await new GenerateProficiencySummaryHandler(db, student, new Clock(), provider).Handle(new("vi"), default);
        Require(view.Status == ProficiencySummaryStatus.Ready && view.Content!.Skills.Length == 1 && provider.Calls == 1,
            $"The first summary was not written and stored: {view.Status}, {view.ErrorCode}, {provider.Calls} calls.");
        await using (var db = open())
        {
            var again = await new GenerateProficiencySummaryHandler(db, student, new Clock(), provider).Handle(new("vi"), default);
            var read = await new GetProficiencySummaryHandler(db, student, new Clock()).Handle(new("vi"), default);
            Require(again.Status == ProficiencySummaryStatus.Ready && read.Status == ProficiencySummaryStatus.Ready && provider.Calls == 1,
                "A current summary was asked for again.");
            var rows = await db.StudentProficiencySummaries.AsNoTracking().Where(s => s.StudentId == studentId).ToListAsync();
            Require(rows.Count == 1 && rows[0].Status == "Completed" && rows[0].LeaseUntil is null && rows[0].EvidenceFingerprint.Length == 64,
                "The stored summary row is not as expected.");
            // The database refuses a second row for the same student and language, and a status the code never writes.
            await RequireRefusedAsync(db, $"INSERT INTO student_proficiency_summaries (student_id, language, status, prompt_version, evidence_fingerprint, summary_json, model, created_at, updated_at) VALUES ({studentId}, 'vi', 'Completed', 'v', 'f', jsonb_build_object(), 'm', now(), now())");
            await RequireRefusedAsync(db, $"INSERT INTO student_proficiency_summaries (student_id, language, status, prompt_version, evidence_fingerprint, summary_json, model, created_at, updated_at) VALUES ({studentId}, 'en', 'Pending', 'v', 'f', jsonb_build_object(), 'm', now(), now())");
            // Make the stored summary out of date, as new evidence would.
            await db.Database.ExecuteSqlRawAsync($"UPDATE student_proficiency_summaries SET evidence_fingerprint = 'older' WHERE student_id = {studentId}");
        }

        // Two requests at once for an out-of-date summary: one claims it and asks, the other sees it being written.
        var slow = new CountingSummaryProvider { Delay = TimeSpan.FromSeconds(2) };
        await using var first = open();
        await using var second = open();
        var views = await Task.WhenAll(
            new GenerateProficiencySummaryHandler(first, student, new Clock(), slow).Handle(new("vi"), default),
            new GenerateProficiencySummaryHandler(second, student, new Clock(), slow).Handle(new("vi"), default));
        Require(slow.Calls == 1 && views.Count(v => v.Status == ProficiencySummaryStatus.Ready) >= 1,
            $"Two requests at once reached the provider {slow.Calls} times: {string.Join(", ", views.Select(v => v.Status))}.");
        Console.WriteLine($"Proficiency summary: stored once, not asked again, two requests at once made {slow.Calls} provider call ({string.Join(" + ", views.Select(v => v.Status))}).");
    }

    private static async Task RequireRefusedAsync(ApplicationDbContext db, string sql)
    {
        try { await db.Database.ExecuteSqlRawAsync(sql); }
        catch (Npgsql.PostgresException) { return; }
        throw new InvalidOperationException("The database accepted: " + sql);
    }

    private sealed class CountingSummaryProvider : IProficiencySummaryGenerator
    {
        private int calls;
        public int Calls => calls;
        public TimeSpan Delay { get; init; }

        public async Task<ProficiencySummaryGeneration> GenerateAsync(ProficiencyEvidence evidence, string language, CancellationToken ct)
        {
            Interlocked.Increment(ref calls);
            if (Delay > TimeSpan.Zero) await Task.Delay(Delay, ct);
            var skill = evidence.Skills.First();
            return new("acceptance", new ProficiencySummaryContent($"{skill.Skill} is your measured skill.", "You are making progress.",
                [new(skill.Skill, $"You work at {skill.Level} in {skill.Skill}.", "Keep stretching yourself.", "Aim for the next level.", [skill.Id])],
                [new("Keep practising.", skill.Skill)], "Well done."), null);
        }
    }
}
