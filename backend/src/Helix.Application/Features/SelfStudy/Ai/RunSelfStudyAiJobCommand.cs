using System.Diagnostics;
using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.SelfStudy.Ai;

/// <summary>Runs one queued self-study AI job: write, check, and save what passed as drafts. Sent only by the background worker.</summary>
public sealed record RunSelfStudyAiJobCommand(long JobId) : IRequest<SelfStudyAiJobOutcome?>;

/// <summary>Null from the handler means the job was not this run's to do (already taken, finished or expired).</summary>
/// <param name="StudentId">The student whose session caused the job, with the skill and session size: after a job that saved
/// something, their buffer is checked again, so a student who keeps practising keeps finding new questions.</param>
public sealed record SelfStudyAiJobOutcome(string Status, string? ErrorCode, int Written, int Passed, int Saved,
    long? StudentId = null, string? Skill = null, int QuestionCount = 5);

public sealed class RunSelfStudyAiJobCommandHandler(
    IApplicationDbContext db,
    IDateTimeService clock,
    SelfStudyAiPolicy policy,
    ISelfStudyQuestionWriter writer,
    ICatalogAiReviewer reviewer,
    ISelfStudyOptionJudge judge,
    ILogger<RunSelfStudyAiJobCommandHandler>? logger = null) : IRequestHandler<RunSelfStudyAiJobCommand, SelfStudyAiJobOutcome?>
{
    /// <summary>Questions shown to the writer as "do not repeat". Self-study ones only, never placement.</summary>
    private const int AvoidApproved = 20;
    private const int MaxLabels = 40;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private sealed record Rejected(long Number, string Prompt, IReadOnlyList<string> Reasons);

    private sealed class Run
    {
        public required ContentJob Job { get; init; }
        public required SelfStudyAiJobParameters Parameters { get; init; }
        public Dictionary<string, long> Milliseconds { get; } = [];
        public string Models { get; set; } = "";
        public List<AiCandidate> Candidates { get; set; } = [];
        public int Saved { get; set; }
        /// <summary>The job was closed by someone else (its lease ran out) before the save.</summary>
        public bool Lost { get; set; }
    }

    public async Task<SelfStudyAiJobOutcome?> Handle(RunSelfStudyAiJobCommand request, CancellationToken cancellationToken)
    {
        if (!policy.Enabled) return null;
        var job = await ClaimAsync(request.JobId, cancellationToken);
        if (job is null) return null;

        if (SelfStudyAiScheduler.Read(job.ParametersJson) is not { } parameters || !policy.Writes(parameters.Skill, parameters.Level))
            return await FinishAsync(new Run { Job = job, Parameters = new("", "", []) }, "Failed", "SELF_STUDY_AI_BAD_JOB");
        var run = new Run { Job = job, Parameters = parameters };

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(policy.JobTimeout);
        try
        {
            var failure = await WriteAndCheckAsync(run, timeout.Token);
            if (failure is not null) return await FinishAsync(run, "Failed", failure);
            await SaveAsync(run, timeout.Token);
            return run.Lost ? Outcome(run, "Failed", SelfStudyAiNames.LeaseExpired) : Outcome(run, "Completed", null);
        }
        catch (OperationCanceledException) when (timeout.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            return await FinishAsync(run, "Failed", SelfStudyAiNames.TimedOut);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger?.LogError(exception, "Self-study AI job {JobId} failed.", job.Id);
            return await FinishAsync(run, "Failed", "SELF_STUDY_AI_ERROR");
        }
    }

    private DateTimeOffset Now() => new(clock.UtcNow, TimeSpan.Zero);

    /// <summary>Takes the job if it is still waiting and alive, and extends its lease for the run.</summary>
    private async Task<ContentJob?> ClaimAsync(long jobId, CancellationToken cancellationToken)
    {
        ContentJob? claimed = null;
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var now = Now();
            var job = await db.ContentJobs.FirstOrDefaultAsync(j => j.Id == jobId && j.Kind == SelfStudyAiNames.JobKind, token);
            if (job is null || job.Status != "Queued" || job.LeaseUntil is not { } lease || lease <= now) return;
            job.Status = "Processing";
            job.LeaseUntil = now + policy.JobTimeout;
            job.UpdatedAt = now;
            await db.SaveChangesAsync(token);
            claimed = job;
        }, cancellationToken);
        return claimed;
    }

    /// <summary>Everything before the save, without holding any transaction. Returns the error code when the job must fail.</summary>
    private async Task<string?> WriteAndCheckAsync(Run run, CancellationToken cancellationToken)
    {
        var (skill, level) = (run.Parameters.Skill, run.Parameters.Level);
        var areaIds = await SelfStudyAiData.AreaIdsAsync(db, skill, cancellationToken);
        var bankId = run.Job.BankId ?? 0;

        // Knowledge-point names already used at this skill and level, the student's weak points first; the writer may use only these and
        // the general label of each topic.
        var known = await (
                from version in db.QuestionContentVersions.AsNoTracking()
                where version.BankId == bankId && version.DeletedAt == null && areaIds.Contains(version.SkillAreaId) &&
                      version.TargetCefr == level
                from label in db.QuestionDetailLabels.AsNoTracking().Where(l => l.QuestionId == version.QuestionId)
                select label.Label)
            .Distinct().ToListAsync(cancellationToken);
        var labels = SelfStudyAiGate.OfferedLabels(skill, run.Parameters.FocusLabels.Concat(known.Order(StringComparer.Ordinal)), MaxLabels);

        var random = new Random(unchecked((int)run.Job.Id * 7919));
        var cellPrompts = await db.QuestionContentVersions.AsNoTracking()
            .Where(v => v.BankId == bankId && v.DeletedAt == null && v.StimulusVersionId == null && areaIds.Contains(v.SkillAreaId) &&
                        v.TargetCefr == level && (v.ReviewStatus == "Approved" ||
                                                  db.ContentJobs.Any(j => j.Id == v.ContentJobId && j.Kind == SelfStudyAiNames.JobKind)))
            .Select(v => new { v.Prompt, Draft = v.ReviewStatus != "Approved" })
            .ToListAsync(cancellationToken);
        var avoid = cellPrompts.Where(p => !p.Draft).Select(p => p.Prompt).OrderBy(_ => random.Next()).Take(AvoidApproved)
            .Concat(cellPrompts.Where(p => p.Draft).Select(p => p.Prompt)).ToList();

        var watch = Stopwatch.StartNew();
        var written = await writer.WriteAsync(new SelfStudyWriteRequest(skill, level, policy.QuestionsPerJob, labels, avoid,
            SelfStudyAiGate.FocusOf(run.Parameters.FocusLabels, labels)), cancellationToken);
        run.Milliseconds["write"] = watch.ElapsedMilliseconds;
        run.Models = written.Model;
        if (written.ExecutionStatus != "Succeeded") return written.ErrorCode ?? "CATALOG_AI_REQUEST_FAILED";

        var candidates = SelfStudyAiGate.Candidates(skill, level, written.Questions.Take(policy.QuestionsPerJob), random);
        run.Candidates = candidates;
        foreach (var candidate in candidates)
            foreach (var reason in SelfStudyAiGate.Structure(candidate)) candidate.Reject(reason);

        await RejectDuplicatesAsync(candidates, areaIds, cancellationToken);

        if (candidates.Any(c => c.Passed))
        {
            watch.Restart();
            var review = await reviewer.ReviewAsync(candidates.Where(c => c.Passed).Select(c => c.ForReview()).ToList(), cancellationToken);
            run.Milliseconds["review"] = watch.ElapsedMilliseconds;
            run.Models += "|" + review.Model;
            if (review.ExecutionStatus != "Succeeded") return review.ErrorCode ?? "CATALOG_AI_REQUEST_FAILED";
            SelfStudyAiGate.ApplyReview(candidates, review);
        }

        if (candidates.Any(c => c.Passed))
        {
            var (sentences, map) = SelfStudyAiGate.JudgeSentences(candidates, random);
            watch.Restart();
            var verdicts = await judge.JudgeAsync(sentences, cancellationToken);
            run.Milliseconds["judge"] = watch.ElapsedMilliseconds;
            run.Models += "|" + verdicts.Model;
            if (verdicts.ExecutionStatus != "Succeeded") return verdicts.ErrorCode ?? "CATALOG_AI_REQUEST_FAILED";
            SelfStudyAiGate.ApplyJudge(candidates, map, verdicts);
        }
        return null;
    }

    /// <summary>
    /// Against both banks, compared here and never sent anywhere: the same question anywhere (deleted ones too), or nearly the same
    /// wording in the same skill.
    /// </summary>
    private async Task RejectDuplicatesAsync(List<AiCandidate> candidates, List<int> areaIds, CancellationToken cancellationToken)
    {
        var fingerprints = candidates.Where(c => c.Passed).Select(c => c.Fingerprint()).Distinct().ToList();
        if (fingerprints.Count == 0) return;
        var existing = (await db.QuestionContentVersions.AsNoTracking()
            .Where(v => fingerprints.Contains(v.DuplicateFingerprint))
            .Select(v => v.DuplicateFingerprint).Distinct().ToListAsync(cancellationToken)).ToHashSet(StringComparer.Ordinal);
        var questions = await db.QuestionContentVersions.AsNoTracking()
            .Where(v => v.DeletedAt == null && areaIds.Contains(v.SkillAreaId))
            .Select(v => new
            {
                v.Prompt,
                Options = v.Options.OrderBy(o => o.DisplayOrder).Select(o => new { o.Content, o.IsCorrect }).ToList(),
            })
            .ToListAsync(cancellationToken);
        var words = questions.Select(q => (IReadOnlySet<string>)SelfStudyAiGate.Words(q.Prompt))
            .Where(w => w.Count >= SelfStudyAiGate.MinComparableWords).ToList();
        SelfStudyAiGate.RejectDuplicates(candidates, existing, words);
        SelfStudyAiGate.RejectNearCopies(candidates, questions.Select(q => new KnownQuestion(q.Prompt,
            q.Options.Select(o => o.Content).ToList(),
            SelfStudyNearDuplicates.Answer(q.Options.Where(o => o.IsCorrect).Select(o => o.Content)))).ToList());
    }

    /// <summary>
    /// Saves what passed through the catalog's own draft writer, under the catalog lock, with its gate record, and closes the job.
    /// Duplicates and the cell limit are checked again: another job may have saved in the meantime.
    /// </summary>
    private async Task SaveAsync(Run run, CancellationToken cancellationToken)
    {
        var (skill, level) = (run.Parameters.Skill, run.Parameters.Level);
        var area = await SelfStudyAiData.SaveAreaAsync(db, skill, cancellationToken)
                   ?? throw new InvalidOperationException($"No skill area is named {skill}.");
        var areaIds = await SelfStudyAiData.AreaIdsAsync(db, skill, cancellationToken);

        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var now = Now();
            var job = await db.ContentJobs.FirstAsync(j => j.Id == run.Job.Id, token);
            if (job.Status != "Processing")
            {
                run.Lost = true; // expired meanwhile: nothing is saved for a dead job
                return;
            }

            var passing = run.Candidates.Where(c => c.Passed).ToList();
            var fingerprints = passing.Select(c => c.Fingerprint()).ToList();
            var taken = (await db.QuestionContentVersions.AsNoTracking().Where(v => fingerprints.Contains(v.DuplicateFingerprint))
                .Select(v => v.DuplicateFingerprint).ToListAsync(token)).ToHashSet(StringComparer.Ordinal);
            foreach (var candidate in passing.Where(c => taken.Contains(c.Fingerprint())))
                candidate.Reject("duplicate: saved by another job meanwhile");

            var inCell = await db.QuestionContentVersions.AsNoTracking().CountAsync(q =>
                q.DeletedAt == null && q.ReviewStatus == "Draft" && q.TargetCefr == level && areaIds.Contains(q.SkillAreaId) &&
                db.ContentJobs.Any(j => j.Id == q.ContentJobId && j.Kind == SelfStudyAiNames.JobKind), token);
            var room = Math.Max(0, policy.MaxDraftsPerCell - inCell);
            foreach (var candidate in run.Candidates.Where(c => c.Passed).Skip(room))
                candidate.Reject("limit: the skill and level already hold the most drafts allowed");

            var bank = await CatalogAuthoringAccess.BankAsync(db, BankType.Practice, token);
            var context = new CatalogSaveContext(bank);
            var saved = new List<(AiCandidate Candidate, long VersionId)>();
            foreach (var candidate in run.Candidates.Where(c => c.Passed))
            {
                var input = new CatalogQuestionInput
                {
                    BankType = BankType.Practice,
                    SkillAreaId = area.Id,
                    SkillCode = skill,
                    Type = QuestionType.SingleChoice,
                    Prompt = candidate.Prompt,
                    MaxPoints = 1,
                    TargetCefr = level,
                    DetailLabel = candidate.Label,
                    Options = candidate.Options
                        .Select((o, i) => new CatalogOptionInput(o.Key, o.Content, i, o.Key == candidate.CorrectKey)).ToArray(),
                    Explanation = candidate.Explanation(),
                    OriginKind = "AI",
                    ContentJobId = job.Id,
                };
                var version = await CatalogDraftWriter.SaveStandaloneAsync(db, input, job.RequestedBy, token, context);
                saved.Add((candidate, version.Id));
            }

            // The gate record binds to the content as the database stores it (jsonb rewrites the explanation), so it is read back.
            var ids = saved.Select(s => s.VersionId).ToList();
            var stored = await db.QuestionContentVersions.AsNoTracking().Include(v => v.Options)
                .Where(v => ids.Contains(v.Id)).ToDictionaryAsync(v => v.Id, token);
            foreach (var (candidate, versionId) in saved)
                db.ContentQualityChecks.Add(new ContentQualityCheck
                {
                    QuestionVersionId = versionId,
                    ContentFingerprint = QuestionContentPolicy.DraftFingerprint(stored[versionId]),
                    SourceFingerprint = "",
                    PolicyVersion = SelfStudyAiNames.GatePolicy,
                    Model = Clip(run.Models, 120),
                    PromptVersion = Clip(PromptVersions(), 60),
                    ExecutionStatus = "Succeeded",
                    FindingsJson = JsonSerializer.Serialize(candidate.Findings),
                    RequestedBy = job.RequestedBy,
                    FinishedAt = now,
                    CreatedAt = now,
                    UpdatedAt = now,
                });

            run.Saved = saved.Count;
            Close(job, run, "Completed", null, now);
            await db.SaveChangesAsync(token);
        }, cancellationToken);

        logger?.LogInformation("Self-study AI job {JobId} ({Skill} {Level}): written {Written}, passed {Passed}, saved {Saved}.",
            run.Job.Id, skill, level, run.Candidates.Count, run.Candidates.Count(c => c.Passed), run.Saved);
    }

    private static string PromptVersions() => "writer-v4+review+judge-v1";

    /// <summary>Records a failure, unless the job was already closed by someone else. Never cancelled: it must leave the row tidy.</summary>
    private async Task<SelfStudyAiJobOutcome> FinishAsync(Run run, string status, string errorCode)
    {
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var job = await db.ContentJobs.FirstAsync(j => j.Id == run.Job.Id, token);
            if (job.Status != "Processing") return;
            Close(job, run, status, errorCode, Now());
            await db.SaveChangesAsync(token);
        }, CancellationToken.None);
        logger?.LogWarning("Self-study AI job {JobId} failed with {ErrorCode}.", run.Job.Id, errorCode);
        return Outcome(run, status, errorCode);
    }

    private static void Close(ContentJob job, Run run, string status, string? errorCode, DateTimeOffset now)
    {
        job.Status = status;
        job.ErrorCode = errorCode;
        job.FinishedAt = now;
        job.UpdatedAt = now;
        job.ResultManifestJson = JsonSerializer.Serialize(new
        {
            written = run.Candidates.Count,
            passed = run.Candidates.Count(c => c.Passed),
            saved = run.Saved,
            models = run.Models,
            milliseconds = run.Milliseconds,
            rejected = run.Candidates.Where(c => !c.Passed)
                .Select(c => new Rejected(c.Number, Clip(c.Prompt, 160), c.Rejections)).ToList(),
        }, Json);
    }

    private static SelfStudyAiJobOutcome Outcome(Run run, string status, string? errorCode) =>
        new(status, errorCode, run.Candidates.Count, run.Candidates.Count(c => c.Passed), run.Saved, run.Job.RequestedBy,
            run.Parameters.Skill, run.Parameters.QuestionCount);

    private static string Clip(string text, int length) => text.Length <= length ? text : text[..length];
}
