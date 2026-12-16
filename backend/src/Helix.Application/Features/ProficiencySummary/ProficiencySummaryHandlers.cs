using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ProficiencySummary;

internal static class ProficiencySummaryPolicy
{
    /// <summary>How long a request may hold a summary while the AI writes it; after that another request may take over.</summary>
    public static readonly TimeSpan Lease = TimeSpan.FromMinutes(4);

    public static string Language(string? language) =>
        language?.Trim().StartsWith("vi", StringComparison.OrdinalIgnoreCase) == true ? "vi" : "en";

    public static DateTimeOffset Now(IDateTimeService clock) => new(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));

    /// <summary>The signed-in student. Only students have a proficiency summary, and only their own.</summary>
    /// <remarks>Uses the account row the JWT validator already read for this request, so the page does not read it again.</remarks>
    public static async Task<long> StudentIdAsync(IApplicationDbContext db, ICurrentUserService user, CancellationToken ct)
    {
        try
        {
            return await Common.Security.CurrentActorResolver.ActiveStudentIdAsync(db, user, ct);
        }
        catch (Common.Exceptions.NotFoundException)
        {
            // As before: an account that is gone may not read a summary either.
            throw new Common.Exceptions.ForbiddenAccessException();
        }
    }

    public static ProficiencySummaryView Unavailable(string language) =>
        new(ProficiencySummaryStatus.Unavailable, language, null, null, null, new([], []), new(0, null, 0, 0, 0, false, 0, 0), []);

    /// <summary>
    /// What the evidence says about each assessable skill, for the basis line under its assessment: topics named as the Learning Hub names
    /// them, in the page's language, from the placement test and then from practice.
    /// </summary>
    public static ProficiencySkillBasis[] SkillBasis(ProficiencyEvidence evidence, string language) =>
        ProficiencySummaryPrompt.AssessableSkills(evidence).Select(skill =>
        {
            var state = evidence.Skills.FirstOrDefault(s => s.Skill == skill);
            string[] Named(TopicSignal signal) =>
                evidence.Topics.Where(t => t.Skill == skill && t.Signal == signal).Select(t => ProficiencyTopics.Name(t.Code, t.Topic, language))
                    .Concat(evidence.PracticeTopics.Where(p => p.Skill == skill && p.Signal == signal)
                        .Select(p => ProficiencyTopics.Name(p.Code, p.Code, language)))
                    .Distinct(StringComparer.Ordinal).ToArray();
            return new ProficiencySkillBasis(skill, state?.Level, state?.Verdict ?? SkillVerdicts.NotEnoughEvidence,
                evidence.Bands.Where(b => b.Skill == skill).Select(b => new ProficiencyBandBasis(b.Cefr, b.Correct, b.Total)).ToArray(),
                Named(TopicSignal.Strong), Named(TopicSignal.Weak));
        }).ToArray();

    /// <summary>What the page shows for a stored row (or none) and the evidence as it is now.</summary>
    public static ProficiencySummaryView View(StudentProficiencySummary? row, ProficiencyEvidence evidence, string language, DateTimeOffset now)
    {
        var fallback = ProficiencySummaryFallbackRules.Build(evidence, language);
        var basis = ProficiencySummaryFallbackRules.Basis(evidence);
        var skillBasis = SkillBasis(evidence, language);
        if (!evidence.Enough)
            return new(ProficiencySummaryStatus.NotEnoughEvidence, language, null, null, null, fallback, basis, skillBasis);
        if (row is null)
            return new(ProficiencySummaryStatus.Missing, language, null, null, null, fallback, basis, skillBasis);

        // A summary written by an older prompt has another shape: it is not shown, and a new one is due.
        var content = row.PromptVersion == ProficiencySummaryPrompt.Version ? Read(row.SummaryJson, evidence) : null;
        var current = row.EvidenceFingerprint == evidence.Fingerprint && row.PromptVersion == ProficiencySummaryPrompt.Version;
        var status = row.Status switch
        {
            "Generating" when row.LeaseUntil > now => ProficiencySummaryStatus.Generating,
            "Completed" when current && content is not null => ProficiencySummaryStatus.Ready,
            "Failed" when current => ProficiencySummaryStatus.Failed,
            // An older summary, a failure on older evidence or a request that never finished: a new one is due.
            _ => content is null ? ProficiencySummaryStatus.Missing : ProficiencySummaryStatus.Stale
        };
        // A failed attempt shows the system's own picks, not a summary of older evidence.
        var shown = status == ProficiencySummaryStatus.Failed ? null : content;
        return new(status, language, shown, status == ProficiencySummaryStatus.Failed ? row.ErrorCode : null,
            shown is null ? null : row.FinishedAt, fallback, basis, skillBasis);
    }

    private static ProficiencySummaryContentView? Read(string json, ProficiencyEvidence evidence)
    {
        try
        {
            var content = JsonSerializer.Deserialize<ProficiencySummaryContent>(json, ProficiencySummaryPrompt.Json);
            if (content is null || string.IsNullOrWhiteSpace(content.Overview)) return null;
            // Level and verdict come from the evidence as it is now, never from what the model wrote.
            var skills = (content.Skills ?? []).Select(a =>
            {
                var state = evidence.Skills.FirstOrDefault(s => s.Skill == a.Skill);
                return new ProficiencySkillAssessmentView(a.Skill, state?.Level, state?.Verdict ?? SkillVerdicts.NotEnoughEvidence, a.CanDo,
                    a.WorkOn, a.NextGoal, ProficiencySummaryPrompt.Sources(a.EvidenceIds ?? []));
            }).ToArray();
            return new(content.Overview, skills, content.NextSteps ?? []);
        }
        catch (JsonException) { return null; }
    }
}

public sealed class GetProficiencySummaryHandler(
    IApplicationDbContext db, ICurrentUserService user, IDateTimeService clock,
    AdaptivePlacementPolicy.RuntimeCooldown? retakeCooldown = null, SelfStudyBankCache? bankCache = null)
    : IRequestHandler<GetProficiencySummaryQuery, ProficiencySummaryView>
{
    public async Task<ProficiencySummaryView> Handle(GetProficiencySummaryQuery request, CancellationToken ct)
    {
        var language = ProficiencySummaryPolicy.Language(request.Language);
        var studentId = await ProficiencySummaryPolicy.StudentIdAsync(db, user, ct);
        if (!await db.HasProficiencySummarySchemaAsync(ct)) return ProficiencySummaryPolicy.Unavailable(language);
        var now = ProficiencySummaryPolicy.Now(clock);
        var evidence = await ProficiencyEvidenceReader.ReadAsync(db, studentId, now, ct, bankCache, retakeCooldown?.RetakeCooldown);
        var row = await db.StudentProficiencySummaries.AsNoTracking()
            .FirstOrDefaultAsync(s => s.StudentId == studentId && s.Language == language, ct);
        return ProficiencySummaryPolicy.View(row, evidence, language, now);
    }
}

public sealed class GenerateProficiencySummaryHandler(
    IApplicationDbContext db, ICurrentUserService user, IDateTimeService clock, IProficiencySummaryGenerator generator,
    AdaptivePlacementPolicy.RuntimeCooldown? retakeCooldown = null, SelfStudyBankCache? bankCache = null)
    : IRequestHandler<GenerateProficiencySummaryCommand, ProficiencySummaryView>
{
    public async Task<ProficiencySummaryView> Handle(GenerateProficiencySummaryCommand request, CancellationToken ct)
    {
        var language = ProficiencySummaryPolicy.Language(request.Language);
        var studentId = await ProficiencySummaryPolicy.StudentIdAsync(db, user, ct);
        if (!await db.HasProficiencySummarySchemaAsync(ct)) return ProficiencySummaryPolicy.Unavailable(language);
        var now = ProficiencySummaryPolicy.Now(clock);
        // Nothing is sent to a provider for a student with too little behind them.
        var evidence = await ProficiencyEvidenceReader.ReadAsync(db, studentId, now, ct, bankCache, retakeCooldown?.RetakeCooldown);
        if (!evidence.Enough) return ProficiencySummaryPolicy.View(null, evidence, language, now);

        var row = await db.StudentProficiencySummaries.FirstOrDefaultAsync(s => s.StudentId == studentId && s.Language == language, ct);
        var view = ProficiencySummaryPolicy.View(row, evidence, language, now);
        // A current summary, or one another request is writing, is returned as it is: reloading the page costs no AI call.
        if (view.Status is ProficiencySummaryStatus.Ready or ProficiencySummaryStatus.Generating) return view;

        // Claim the row. The row's UpdatedAt is a concurrency token and (student, language) is unique, so of two requests at once only
        // one asks the provider; the other reads what the first left.
        if (row is null)
        {
            row = new StudentProficiencySummary { StudentId = studentId, Language = language };
            db.StudentProficiencySummaries.Add(row);
        }
        row.Status = "Generating";
        row.ErrorCode = null;
        row.LeaseUntil = now + ProficiencySummaryPolicy.Lease;
        row.EvidenceFingerprint = evidence.Fingerprint;
        row.PromptVersion = ProficiencySummaryPrompt.Version;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return await CurrentAsync(studentId, evidence, language, now, CancellationToken.None); }

        ProficiencySummaryGeneration generated;
        try
        {
            generated = await AskAsync(evidence, language, ct);
            // A model sometimes slips (a count that is not in the evidence, internal wording). Asking once more is cheaper for the student
            // than the system's own picks; a second slip is reported.
            if (generated.Content is null && generated.ErrorCode == "PROFICIENCY_AI_INVALID_RESULT")
                generated = await AskAsync(evidence, language, ct);
        }
        catch (OperationCanceledException) { generated = new("", null, "PROFICIENCY_AI_INTERRUPTED"); }
        catch (Exception) { generated = new("", null, "PROFICIENCY_AI_FAILED"); }

        // Saved outside the request's cancellation, so an interrupted call leaves a failed row that can be retried, not a stuck lease.
        var finished = ProficiencySummaryPolicy.Now(clock);
        row.Model = generated.Model ?? "";
        row.LeaseUntil = null;
        row.FinishedAt = finished;
        if (generated.Content is not null)
        {
            row.Status = "Completed";
            row.SummaryJson = JsonSerializer.Serialize(generated.Content, ProficiencySummaryPrompt.Json);
            row.ErrorCode = null;
        }
        else
        {
            row.Status = "Failed";
            row.ErrorCode = generated.ErrorCode ?? "PROFICIENCY_AI_FAILED";
        }
        try { await db.SaveChangesAsync(CancellationToken.None); }
        catch (DbUpdateException) { return await CurrentAsync(studentId, evidence, language, finished, CancellationToken.None); }
        return ProficiencySummaryPolicy.View(row, evidence, language, finished);
    }

    /// <summary>The provider's answer after <see cref="ProficiencySummaryPrompt.Accept"/>: whatever a provider returns is checked here.</summary>
    private async Task<ProficiencySummaryGeneration> AskAsync(ProficiencyEvidence evidence, string language, CancellationToken ct)
    {
        var answer = await generator.GenerateAsync(evidence, language, ct);
        if (answer.Content is null) return answer;
        var accepted = ProficiencySummaryPrompt.Accept(answer.Content, evidence);
        return accepted is null ? answer with { Content = null, ErrorCode = "PROFICIENCY_AI_INVALID_RESULT" } : answer with { Content = accepted };
    }

    private async Task<ProficiencySummaryView> CurrentAsync(long studentId, ProficiencyEvidence evidence, string language, DateTimeOffset now,
        CancellationToken ct)
    {
        var row = await db.StudentProficiencySummaries.AsNoTracking()
            .FirstOrDefaultAsync(s => s.StudentId == studentId && s.Language == language, ct);
        return ProficiencySummaryPolicy.View(row, evidence, language, now);
    }
}
