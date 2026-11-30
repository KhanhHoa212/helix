using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy.Commands;

/// <summary>Starts a practice session, or returns the one of that skill that is still open.</summary>
/// <param name="Skill">Grammar, Vocabulary or Reading. Null means "what is suggested today".</param>
/// <param name="DetailLabel">A knowledge point to put first, as a recommendation names it.</param>
/// <param name="Reason">The recommendation's reason code. Anything else is the student's own choice.</param>
public sealed record StartSelfStudySessionCommand(string? Skill = null, string? DetailLabel = null, string? Reason = null)
    : IRequest<SelfStudySessionDto>;

public sealed class StartSelfStudySessionCommandValidator : AbstractValidator<StartSelfStudySessionCommand>
{
    public StartSelfStudySessionCommandValidator()
    {
        RuleFor(x => x.Skill)
            .Must(skill => skill is null || SelfStudyPolicy.Skills.Contains(skill))
            .WithMessage("Self-study offers Grammar, Vocabulary and Reading.");
        RuleFor(x => x.DetailLabel).MaximumLength(CatalogDetailLabel.MaxLength);
        RuleFor(x => x.Reason).MaximumLength(32);
    }
}

public sealed class StartSelfStudySessionCommandHandler : IRequestHandler<StartSelfStudySessionCommand, SelfStudySessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public StartSelfStudySessionCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    private sealed record Choice(string Skill, string Reason, string? DetailLabel);

    public async Task<SelfStudySessionDto> Handle(StartSelfStudySessionCommand request, CancellationToken cancellationToken)
    {
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        var now = SelfStudyAccess.Now(_clock);
        var choice = request.Skill is null
            ? await SuggestedAsync(studentId, now, cancellationToken)
            : new Choice(request.Skill,
                request.Reason is { } reason && SelfStudyReasons.All.Contains(reason) ? reason : SelfStudyReasons.StudentChoice,
                request.DetailLabel);

        SelfStudySession? session = null;
        await _context.ExecuteSelfStudyAsync(studentId, async token =>
        {
            session = await _context.SelfStudySessions.Include(s => s.Items)
                .FirstOrDefaultAsync(s => s.StudentId == studentId && s.Skill == choice.Skill &&
                                          s.Status == SelfStudyStatuses.InProgress, token);
            if (session is not null) return;

            session = await BuildAsync(studentId, choice, now, token);
            _context.SelfStudySessions.Add(session);
            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        var reported = await SelfStudyViews.ReportedAsync(_context, studentId, session!.Items.Select(i => i.QuestionVersionId),
            cancellationToken);
        return SelfStudyViews.Session(session, reported);
    }

    /// <summary>The first skill the recommendations would practise; failing that, any skill the bank can serve.</summary>
    private async Task<Choice> SuggestedAsync(long studentId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var policy = RecommendationPolicy.Default;
        var input = await RecommendationInputReader.ReadAsync(_context, studentId, now, policy, cancellationToken);
        var suggestion = RecommendationPlanner.Plan(input, policy).FirstOrDefault(r =>
            r.Kind != RecommendationKind.Placement && r.Skill is not null && SelfStudyPolicy.Skills.Contains(r.Skill));
        if (suggestion is not null) return new Choice(suggestion.Skill!, suggestion.Reason.ToString(), suggestion.DetailTag);

        var any = SelfStudyPolicy.Skills.FirstOrDefault(input.StudiableSkills.Contains) ?? throw NoContent();
        return new Choice(any, SelfStudyReasons.StudentChoice, null);
    }

    private async Task<SelfStudySession> BuildAsync(long studentId, Choice choice, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var policy = SelfStudyPolicy.Default;
        var areas = await _context.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync(cancellationToken);
        var areaIds = SelfStudyBank.AreaIds(areas.Select(a => (a.Id, a.Name)), choice.Skill);
        var level = await LevelAsync(studentId, choice.Skill, now, policy, cancellationToken);

        var focusKey = CatalogDetailLabel.ToKey(choice.DetailLabel) is { Length: > 0 } key ? key : null;
        var weakKeys = focusKey is not null
            ? new HashSet<string>(StringComparer.Ordinal) { focusKey }
            : SelfStudyHistory.WeakKeys(await SelfStudyHistory.DetailsAsync(_context, studentId, now, policy, cancellationToken),
                choice.Skill, RecommendationPolicy.Default);
        var seen = await SelfStudyHistory.SeenFamiliesAsync(_context, studentId, cancellationToken);
        var seed = unchecked(studentId * 1_000_003L + now.UtcTicks);

        IReadOnlyList<PickedQuestion> picked;
        PassageSnapshot? passage = null;
        if (choice.Skill == CompanionSkills.Reading)
        {
            var chosen = SelfStudySelector.Passage(
                await SelfStudyBank.PassagesAsync(_context, areaIds, cancellationToken), seen, level, weakKeys, seed)
                ?? throw NoContent();
            picked = chosen.Passage.Questions.Select(q => new PickedQuestion(q, chosen.IsReview)).ToList();
            passage = await SelfStudyBank.PassageAsync(_context, chosen.Passage.StimulusVersionId, cancellationToken);
        }
        else
        {
            picked = SelfStudySelector.Questions(
                await SelfStudyBank.QuestionsAsync(_context, areaIds, cancellationToken), seen, level, weakKeys, seed,
                policy.QuestionsPerSession);
            if (picked.Count == 0) throw NoContent();
        }

        var snapshots = await SelfStudyBank.SnapshotsAsync(_context, picked.Select(p => p.Question.VersionId).ToList(),
            cancellationToken);

        return new SelfStudySession
        {
            StudentId = studentId,
            Skill = choice.Skill,
            PracticeLevel = level,
            // Only a focus the session really practises is remembered: the screen names it.
            FocusLabelKey = focusKey is not null && picked.Any(p => p.Question.LabelKey == focusKey) ? focusKey : null,
            ReasonCode = choice.Reason,
            PassageJson = passage is null ? null : SelfStudySnapshots.Write(passage),
            Status = SelfStudyStatuses.InProgress,
            QuestionCount = picked.Count,
            CreatedAt = now,
            UpdatedAt = now,
            Items = picked.Select((p, index) =>
            {
                var labelled = p.Question is { Label: not null, LabelKey: not null };
                return new SelfStudyItem
                {
                    Position = index + 1,
                    QuestionVersionId = p.Question.VersionId,
                    FamilyId = p.Question.FamilyId,
                    Source = SelfStudySources.Approved,
                    IsReview = p.IsReview,
                    DetailLabel = labelled ? p.Question.Label : null,
                    DetailLabelKey = labelled ? p.Question.LabelKey : null,
                    SnapshotJson = SelfStudySnapshots.Write(snapshots[p.Question.VersionId]),
                };
            }).ToList(),
        };
    }

    /// <summary>Practice starts at the level that was measured, and follows how the recent sessions went.</summary>
    private async Task<string> LevelAsync(long studentId, string skill, DateTimeOffset now, SelfStudyPolicy policy,
        CancellationToken cancellationToken)
    {
        var mastery = await _context.StudentAiMemories.AsNoTracking()
            .Where(m => m.StudentId == studentId).Select(m => m.SkillMasteryJson).FirstOrDefaultAsync(cancellationToken);
        var measured = LearningStateReader.Read(mastery)?.Of(skill).Measured;
        var sessions = await SelfStudyHistory.OverviewAsync(_context, studentId, now, policy, cancellationToken);
        return SelfStudyLevels.Practice(measured?.Band, measured?.At, sessions.Practiced[skill], policy);
    }

    private static ConflictException NoContent() =>
        new("There are no practice questions for this yet.", SelfStudyCodes.NoContent);
}
