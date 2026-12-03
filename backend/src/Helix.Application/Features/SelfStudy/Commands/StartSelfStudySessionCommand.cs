using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.SelfStudy.Commands;

/// <summary>Starts a practice session, or returns the one of that skill that is still open.</summary>
/// <param name="Skill">Grammar, Vocabulary or Reading. Null means "what is suggested today".</param>
/// <param name="DetailLabel">A knowledge point to put first, as a recommendation names it.</param>
/// <param name="Reason">The recommendation's reason code. Anything else is the student's own choice.</param>
/// <param name="QuestionCount">Grammar and Vocabulary: 5, 10, 15 or 20 questions (5 when left out). A reading session is one passage.</param>
/// <param name="RetryOfSessionId">Practise again the questions answered wrong in this finished session. Nothing of it is scored.</param>
public sealed record StartSelfStudySessionCommand(
    string? Skill = null,
    string? DetailLabel = null,
    string? Reason = null,
    int? QuestionCount = null,
    long? RetryOfSessionId = null) : IRequest<SelfStudySessionDto>;

public sealed class StartSelfStudySessionCommandValidator : AbstractValidator<StartSelfStudySessionCommand>
{
    public StartSelfStudySessionCommandValidator()
    {
        RuleFor(x => x.Skill)
            .Must(skill => skill is null || SelfStudyPolicy.Skills.Contains(skill))
            .WithMessage("Self-study offers Grammar, Vocabulary and Reading.");
        RuleFor(x => x.DetailLabel).MaximumLength(CatalogDetailLabel.MaxLength);
        RuleFor(x => x.Reason).MaximumLength(32);
        RuleFor(x => x.QuestionCount)
            .Must(count => count is null || SelfStudyPolicy.QuestionCounts.Contains(count.Value))
            .WithMessage("Choose 5, 10, 15 or 20 questions.");
        RuleFor(x => x.RetryOfSessionId).GreaterThan(0).When(x => x.RetryOfSessionId is not null);
    }
}

public sealed class StartSelfStudySessionCommandHandler : IRequestHandler<StartSelfStudySessionCommand, SelfStudySessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly SelfStudyAiPolicy _ai;
    private readonly ISelfStudyAiQueue? _aiQueue;
    private readonly ILogger<StartSelfStudySessionCommandHandler>? _logger;

    public StartSelfStudySessionCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock,
        SelfStudyAiPolicy? ai = null, ISelfStudyAiQueue? aiQueue = null, ILogger<StartSelfStudySessionCommandHandler>? logger = null,
        SelfStudyBankCache? bankCache = null, AdaptivePlacementPolicy.RuntimeCooldown? retakeCooldown = null)
    {
        _bankCache = bankCache;
        _retakeCooldown = retakeCooldown;
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        // Without a queue nothing could run a job, so AI questions are off.
        _ai = ai is { Enabled: true } && aiQueue is not null ? ai : SelfStudyAiPolicy.Off;
        _aiQueue = aiQueue;
        _logger = logger;
    }

    private readonly SelfStudyBankCache? _bankCache;
    private readonly AdaptivePlacementPolicy.RuntimeCooldown? _retakeCooldown;

    private sealed record Choice(string Skill, string Reason, string? DetailLabel);

    /// <summary>
    /// What a new Grammar or Vocabulary session says about the bank: how many new questions at the level it found, and what the AI
    /// side should decide on once the session is saved.
    /// </summary>
    /// <param name="PlannedReview">Review of questions last answered wrong that the session holds on purpose; they are not a gap.</param>
    private sealed record Shortfall(int Requested, int NewAtLevel, AiFollowUp? Ai, int PlannedReview = 0)
    {
        public bool FellShort => NewAtLevel < Requested - PlannedReview;
    }

    private sealed record AiFollowUp(string Level, List<int> AreaIds, int UnseenAfter, int UnseenDraftsAfter, List<string> FocusLabels);

    public async Task<SelfStudySessionDto> Handle(StartSelfStudySessionCommand request, CancellationToken cancellationToken)
    {
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        var now = SelfStudyAccess.Now(_clock);
        if (request.RetryOfSessionId is { } retryOf) return await RetryAsync(studentId, retryOf, now, cancellationToken);

        var choice = request.Skill is null
            ? await SuggestedAsync(studentId, now, cancellationToken)
            : new Choice(request.Skill,
                request.Reason is { } reason && SelfStudyReasons.All.Contains(reason) ? reason : SelfStudyReasons.StudentChoice,
                request.DetailLabel);
        var count = request.QuestionCount ?? SelfStudyPolicy.Default.QuestionsPerSession;

        SelfStudySession? session = null;
        Shortfall? shortfall = null;
        var leftCounted = false;
        await _context.ExecuteSelfStudyAsync(studentId, async token =>
        {
            shortfall = null; // a retried transaction starts again
            leftCounted = false;
            var open = await OpenSessionAsync(studentId, choice.Skill, token);
            if (open is not null && SelfStudyLifecycle.IsFreshAndUntouched(open, now))
            {
                // A second tap on Start: the same session.
                session = open;
                return;
            }
            if (open is not null)
            {
                // The student walked away from it: it ends first, so its unanswered questions are new again for this one.
                leftCounted = await SelfStudyLifecycle.LeaveAsync(_context, open, now, token);
                await _context.SaveChangesAsync(token);
            }

            (session, shortfall) = await BuildAsync(studentId, choice, count, now, token);
            _context.SelfStudySessions.Add(session);
            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        // A session ended here added evidence: the skill state is rebuilt from the ledger, as when it ends on its own.
        if (leftCounted) await LearningStateWriter.RefreshAsync(_context, studentId, now, cancellationToken, _logger);
        var notice = shortfall is null ? null : await NoticeAsync(studentId, choice.Skill, shortfall, now, cancellationToken);
        var reported = await SelfStudyViews.ReportedAsync(_context, studentId, session!.Items.Select(i => i.QuestionVersionId),
            cancellationToken);
        return SelfStudyViews.Session(session, reported) with
        {
            Notice = notice,
            NewQuestionCount = notice is null ? null : shortfall!.NewAtLevel,
        };
    }

    private Task<SelfStudySession?> OpenSessionAsync(long studentId, string skill, CancellationToken token) =>
        _context.SelfStudySessions.Include(s => s.Items)
            .FirstOrDefaultAsync(s => s.StudentId == studentId && s.Skill == skill && s.Status == SelfStudyStatuses.InProgress, token);

    /// <summary>
    /// After the session is saved: asks the AI for more questions when the student is running out, and says what the student should
    /// know when this session already had to make do with earlier or easier questions. Never fails the request.
    /// </summary>
    private async Task<string?> NoticeAsync(long studentId, string skill, Shortfall shortfall, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        // Running low is two sessions of the size the student chose, and AI questions for two sessions' share.
        var ai = SelfStudyAiTrigger.ForSessionsOf(_ai, shortfall.Requested);
        if (shortfall.Ai is not { } followUp) return shortfall.FellShort ? SelfStudyNotices.FewNewQuestions : null;

        // Usual case: nothing to tell the student, so the check runs in the background and costs this request nothing.
        if (!shortfall.FellShort)
        {
            if (!SelfStudyAiPlanner.Enough(ai, followUp.UnseenAfter, followUp.UnseenDraftsAfter))
                SelfStudyAiTrigger.RequestCheck(ai, _aiQueue, studentId, skill, shortfall.Requested);
            return null;
        }

        // This session already had to make do: decide now, so the screen can say whether new questions are on their way.
        SelfStudyAiDecision decision;
        try
        {
            decision = await SelfStudyAiScheduler.TryQueueAsync(_context, ai, _aiQueue!, studentId, skill, followUp.Level,
                followUp.UnseenAfter, followUp.UnseenDraftsAfter, followUp.AreaIds, followUp.FocusLabels, now, cancellationToken,
                shortfall.Requested);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            _logger?.LogWarning(exception, "Self-study AI could not be asked for more {Skill} questions.", skill);
            decision = SelfStudyAiDecision.CoolingDown;
        }

        return decision switch
        {
            SelfStudyAiDecision.Queue or SelfStudyAiDecision.Busy => SelfStudyNotices.NewQuestionsPreparing,
            SelfStudyAiDecision.CellFull or SelfStudyAiDecision.StudentLimit or SelfStudyAiDecision.CoolingDown => SelfStudyNotices.NewQuestionsLimit,
            _ => SelfStudyNotices.FewNewQuestions,
        };
    }

    /// <summary>
    /// A session of the questions answered wrong in a finished one, copied as they were shown. All of them are review, so nothing is
    /// scored and the practice level does not move. An open session of the skill is returned instead, as for any start.
    /// </summary>
    private async Task<SelfStudySessionDto> RetryAsync(long studentId, long sourceId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        SelfStudySession? session = null;
        await _context.ExecuteSelfStudyAsync(studentId, async token =>
        {
            var source = await _context.SelfStudySessions.AsNoTracking().Include(s => s.Items)
                .FirstOrDefaultAsync(s => s.Id == sourceId && s.StudentId == studentId, token)
                ?? throw new NotFoundException("Practice session not found.");
            if (source.Status != SelfStudyStatuses.Completed)
                throw new ConflictException("Finish the session before practising its mistakes.", SelfStudyCodes.SessionClosed);
            var wrong = source.Items.Where(i => i.IsCorrect == false).OrderBy(i => i.Position).ToList();
            if (wrong.Count == 0) throw new ConflictException("Every answer of this session was right.", SelfStudyCodes.NothingToRetry);

            session = await OpenSessionAsync(studentId, source.Skill, token);
            if (session is not null) return;

            session = new SelfStudySession
            {
                StudentId = studentId,
                Skill = source.Skill,
                PracticeLevel = source.PracticeLevel,
                ReasonCode = SelfStudyReasons.RetryMistakes,
                PassageJson = source.PassageJson,
                Status = SelfStudyStatuses.InProgress,
                QuestionCount = wrong.Count,
                CreatedAt = now,
                UpdatedAt = now,
                Items = wrong.Select((item, index) => new SelfStudyItem
                {
                    Position = index + 1,
                    QuestionVersionId = item.QuestionVersionId,
                    FamilyId = item.FamilyId,
                    Source = item.Source,
                    IsReview = true,
                    DetailLabel = item.DetailLabel,
                    DetailLabelKey = item.DetailLabelKey,
                    SnapshotJson = item.SnapshotJson,
                }).ToList(),
            };
            _context.SelfStudySessions.Add(session);
            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        var reported = await SelfStudyViews.ReportedAsync(_context, studentId, session!.Items.Select(i => i.QuestionVersionId),
            cancellationToken);
        return SelfStudyViews.Session(session, reported);
    }

    /// <summary>
    /// The first skill the recommendations would practise; failing that, any skill the bank can serve. It reads what the Learning Hub
    /// reads (<see cref="RecommendationInputReader.ReadSnapshotAsync"/>), so "Start" opens the skill the screen is recommending: the
    /// retake wait and the skills that reached the practice ceiling count here too. That is one more read than before (the student's
    /// sessions), only when no skill was chosen.
    /// </summary>
    private async Task<Choice> SuggestedAsync(long studentId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var policy = RecommendationPolicy.Default;
        var snapshot = await RecommendationInputReader.ReadSnapshotAsync(
            _context, studentId, now, policy, cancellationToken, _bankCache, _retakeCooldown?.RetakeCooldown);
        var input = snapshot.Input;
        var suggestion = snapshot.Items.FirstOrDefault(r =>
            r.Kind != RecommendationKind.Placement && r.Skill is not null && SelfStudyPolicy.Skills.Contains(r.Skill));
        if (suggestion is not null) return new Choice(suggestion.Skill!, suggestion.Reason.ToString(), suggestion.DetailTag);

        var any = SelfStudyPolicy.Skills.FirstOrDefault(input.StudiableSkills.Contains) ?? throw NoContent();
        return new Choice(any, SelfStudyReasons.StudentChoice, null);
    }

    private async Task<(SelfStudySession Session, Shortfall? Shortfall)> BuildAsync(long studentId, Choice choice, int count,
        DateTimeOffset now, CancellationToken cancellationToken)
    {
        var policy = SelfStudyPolicy.Default;
        var areas = await _context.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync(cancellationToken);
        var areaIds = SelfStudyBank.AreaIds(areas.Select(a => (a.Id, a.Name)), choice.Skill);
        var level = await SelfStudyHistory.PracticeLevelAsync(_context, studentId, choice.Skill, now, policy, cancellationToken);
        Shortfall? shortfall = null;

        var focusKey = CatalogDetailLabel.ToKey(choice.DetailLabel) is { Length: > 0 } key ? key : null;
        var weakKeys = focusKey is not null
            ? new HashSet<string>(StringComparer.Ordinal) { focusKey }
            : SelfStudyHistory.WeakKeys(await SelfStudyHistory.DetailsAsync(_context, studentId, now, policy, cancellationToken),
                choice.Skill, RecommendationPolicy.Default);
        var (seen, everWrong) = await SelfStudyHistory.SeenAsync(_context, studentId, cancellationToken);
        // A question answered wrong comes back for review only after a while, never in the very next session.
        var lastWrong = everWrong.Where(family => seen.TryGetValue(family, out var given) && now - given >= policy.ReviewAfter)
            .ToHashSet();
        var seed = unchecked(studentId * 1_000_003L + now.UtcTicks);

        IReadOnlyList<PickedQuestion> picked;
        Dictionary<long, QuestionSnapshot>? snapshots = null;
        PassageSnapshot? passage = null;
        if (choice.Skill == CompanionSkills.Reading)
        {
            async Task<PickedPassage?> PickPassage() => SelfStudySelector.Passage(
                await SelfStudyBankReads.PassagesAsync(_context, _bankCache, areaIds, cancellationToken), seen, level, weakKeys, seed);
            var chosen = await PickPassage() ?? throw NoContent();
            if (_bankCache is not null && !await AllStillUsableAsync(chosen.Passage.Questions, cancellationToken))
            {
                _bankCache.Invalidate();
                chosen = await PickPassage() ?? throw NoContent();
            }
            picked = chosen.Passage.Questions.Select(q => new PickedQuestion(q, chosen.IsReview)).ToList();
            passage = await SelfStudyBank.PassageAsync(_context, chosen.Passage.StimulusVersionId, cancellationToken);
        }
        else
        {
            // AI drafts are read only while AI questions are on; off, self-study is exactly the approved bank.
            var drafts = _ai.Enabled ? await SelfStudyAiData.ServableDraftsAsync(_context, areaIds, cancellationToken) : [];
            async Task<List<BankQuestion>> ReadBank() =>
                [.. await SelfStudyBankReads.QuestionsAsync(_context, _bankCache, areaIds, cancellationToken), .. drafts];
            // Chooses, then reads the text of the chosen questions and of a few backups (one read either way) and swaps a question
            // that reads nearly the same as an earlier one for a backup.
            async Task<(IReadOnlyList<PickedQuestion>, Dictionary<long, QuestionSnapshot>)> Choose(List<BankQuestion> from)
            {
                var chosen = SelfStudySelector.Questions(from, seen, level, weakKeys, seed, count, lastWrong, policy);
                var backups = SelfStudySelector.Questions(from, seen, level, weakKeys, seed, Math.Min(2 * count, count + 20), lastWrong,
                    policy);
                var texts = await SelfStudyBank.SnapshotsAsync(_context,
                    chosen.Concat(backups).Select(p => p.Question.VersionId).Distinct().ToList(), cancellationToken);
                return (SelfStudyNearDuplicates.Spread(chosen, backups, texts), texts);
            }
            var bank = await ReadBank();
            (picked, snapshots) = await Choose(bank);
            if (_bankCache is not null && !await AllStillUsableAsync(picked.Select(p => p.Question), cancellationToken))
            {
                // The cached bank was out of date: read it again and choose again, once.
                _bankCache.Invalidate();
                bank = await ReadBank();
                (picked, snapshots) = await Choose(bank);
            }
            if (picked.Count == 0) throw NoContent();

            AiFollowUp? ai = null;
            if (_ai.Enabled && _ai.Writes(choice.Skill, level))
            {
                var after = new Dictionary<long, DateTimeOffset>(seen);
                foreach (var p in picked) after[p.Question.FamilyId] = now;
                ai = new AiFollowUp(level, areaIds, SelfStudySelector.UnseenAtLevel(bank, after, level),
                    SelfStudySelector.UnseenDraftsAtLevel(bank, after, level), SelfStudyAiTrigger.FocusLabels(bank, weakKeys));
            }
            var plannedReview = Math.Min(policy.ReviewSlots(count),
                picked.Count(p => p.IsReview && lastWrong.Contains(p.Question.FamilyId)));
            shortfall = new Shortfall(count, picked.Count(p => !p.IsReview && p.Question.Cefr == level), ai, plannedReview);
        }

        snapshots ??= await SelfStudyBank.SnapshotsAsync(_context, picked.Select(p => p.Question.VersionId).ToList(),
            cancellationToken);

        var session = new SelfStudySession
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
                    Source = p.Question.IsDraft ? SelfStudySources.AiDraft : SelfStudySources.Approved,
                    IsReview = p.IsReview,
                    DetailLabel = labelled ? p.Question.Label : null,
                    DetailLabelKey = labelled ? p.Question.LabelKey : null,
                    SnapshotJson = SelfStudySnapshots.Write(snapshots[p.Question.VersionId]),
                };
            }).ToList(),
        };
        return (session, shortfall);
    }

    /// <summary>Whether every approved question picked from the cached bank is still usable. Drafts are read fresh each time.</summary>
    private async Task<bool> AllStillUsableAsync(IEnumerable<BankQuestion> questions, CancellationToken cancellationToken)
    {
        var approved = questions.Where(q => !q.IsDraft).Select(q => q.VersionId).Distinct().ToList();
        if (approved.Count == 0) return true;
        return (await SelfStudyBank.StillUsableAsync(_context, approved, cancellationToken)).Count == approved.Count;
    }

    private static ConflictException NoContent() =>
        new("There are no practice questions for this yet.", SelfStudyCodes.NoContent);
}
