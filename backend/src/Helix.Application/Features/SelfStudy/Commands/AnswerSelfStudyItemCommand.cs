using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;

namespace Helix.Application.Features.SelfStudy.Commands;

/// <summary>
/// Answers one question and returns the verdict with the explanation. An answer is final; sending the same one again returns the
/// same result, so a retry after a lost reply is safe. The last answer finishes the session.
/// </summary>
public sealed record AnswerSelfStudyItemCommand(long SessionId, long ItemId, IReadOnlyList<string> SelectedKeys)
    : IRequest<SelfStudyAnswerResultDto>;

public sealed class AnswerSelfStudyItemCommandValidator : AbstractValidator<AnswerSelfStudyItemCommand>
{
    public AnswerSelfStudyItemCommandValidator()
    {
        RuleFor(x => x.SessionId).GreaterThan(0);
        RuleFor(x => x.ItemId).GreaterThan(0);
        RuleFor(x => x.SelectedKeys).NotEmpty().Must(keys => keys is null || keys.Count <= 10)
            .WithMessage("Too many options were chosen.");
        RuleForEach(x => x.SelectedKeys).NotEmpty().MaximumLength(40);
    }
}

public sealed class AnswerSelfStudyItemCommandHandler : IRequestHandler<AnswerSelfStudyItemCommand, SelfStudyAnswerResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly ILogger<AnswerSelfStudyItemCommandHandler>? _logger;
    private readonly SelfStudyAiPolicy? _ai;
    private readonly ISelfStudyAiQueue? _aiQueue;

    public AnswerSelfStudyItemCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock,
        ILogger<AnswerSelfStudyItemCommandHandler>? logger = null, SelfStudyAiPolicy? ai = null, ISelfStudyAiQueue? aiQueue = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _logger = logger;
        _ai = ai;
        _aiQueue = aiQueue;
    }

    public async Task<SelfStudyAnswerResultDto> Handle(AnswerSelfStudyItemCommand request, CancellationToken cancellationToken)
    {
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        var now = SelfStudyAccess.Now(_clock);

        SelfStudySession? session = null;
        SelfStudyItem? item = null;
        var finished = false;

        // The usual answer (not the one that ends the set) is read and written without the transaction and the per-student lock:
        // two statements and two round trips (about 85 ms each on the shared database) instead of six. The write is one statement
        // that only changes the session when it is still as it was read, so a second tab, or a second tap, that got there first
        // makes it report "no" and the answer is taken again below, under the lock, as before.
        var read = await _context.SelfStudySessions.AsNoTracking().Include(s => s.Items)
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("Practice session not found.");
        var readItem = read.Items.FirstOrDefault(i => i.Id == request.ItemId)
            ?? throw new NotFoundException("This question is not part of the practice session.");
        var readQuestion = SelfStudySnapshots.Question(readItem.SnapshotJson);
        var readChosen = Chosen(request.SelectedKeys, readQuestion);
        if (readItem.AnsweredAt is not null)
        {
            if (SelfStudySnapshots.Keys(readItem.SelectedKeysJson)?.ToHashSet(StringComparer.Ordinal).SetEquals(readChosen) != true)
                throw new ConflictException("This question was already answered.", SelfStudyCodes.AlreadyAnswered);
            return await ResultAsync(studentId, read, readItem, cancellationToken);
        }
        if (read.Status != SelfStudyStatuses.InProgress)
            throw new ConflictException("This practice session has ended.", SelfStudyCodes.SessionClosed);

        var endsTheSet = read.Items.All(i => i.Id == readItem.Id || i.AnsweredAt is not null);
        if (!endsTheSet)
        {
            var previousUpdatedAt = read.UpdatedAt;
            Apply(read, readItem, readChosen, readQuestion, now);
            if (await _context.RecordSelfStudyAnswerAsync(studentId, read.Id, readItem.Id, readItem.SelectedKeysJson!,
                    readItem.IsCorrect == true, previousUpdatedAt, now, cancellationToken))
                return await ResultAsync(studentId, read, readItem, cancellationToken);
        }

        await _context.ExecuteSelfStudyAsync(studentId, async token =>
        {
            session = await _context.SelfStudySessions.Include(s => s.Items)
                .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, token)
                ?? throw new NotFoundException("Practice session not found.");
            item = session.Items.FirstOrDefault(i => i.Id == request.ItemId)
                ?? throw new NotFoundException("This question is not part of the practice session.");

            var question = SelfStudySnapshots.Question(item.SnapshotJson);
            var chosen = Chosen(request.SelectedKeys, question);
            if (item.AnsweredAt is not null)
            {
                if (SelfStudySnapshots.Keys(item.SelectedKeysJson)?.ToHashSet(StringComparer.Ordinal).SetEquals(chosen) == true)
                    return;
                throw new ConflictException("This question was already answered.", SelfStudyCodes.AlreadyAnswered);
            }
            if (session.Status != SelfStudyStatuses.InProgress)
                throw new ConflictException("This practice session has ended.", SelfStudyCodes.SessionClosed);

            Apply(session, item, chosen, question, now);

            if (session.Items.All(i => i.AnsweredAt is not null))
            {
                await SelfStudyLifecycle.CompleteAsync(_context, session, now, token);
                finished = true;
            }
            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        // After the commit: the skill state is rebuilt from the ledger, and a failure here never undoes the session.
        if (finished)
        {
            await LearningStateWriter.RefreshAsync(_context, studentId, now, cancellationToken, _logger);
            // The next session of this skill should find new questions waiting. Runs in the background.
            SelfStudyAiTrigger.RequestCheck(_ai, _aiQueue, studentId, session!.Skill, session.QuestionCount);
        }

        return await ResultAsync(studentId, session!, item!, cancellationToken);
    }

    private static void Apply(SelfStudySession session, SelfStudyItem item, List<string> chosen, QuestionSnapshot question, DateTimeOffset now)
    {
        item.SelectedKeysJson = SelfStudySnapshots.Write(chosen);
        item.IsCorrect = chosen.ToHashSet(StringComparer.Ordinal).SetEquals(question.CorrectKeys);
        item.AnsweredAt = now;
        if (item.IsCorrect == true) session.CorrectCount++;
        session.UpdatedAt = now;
    }

    private async Task<SelfStudyAnswerResultDto> ResultAsync(long studentId, SelfStudySession session, SelfStudyItem item,
        CancellationToken cancellationToken)
    {
        var reported = await SelfStudyViews.ReportedAmongReviewAsync(_context, studentId, [item], cancellationToken);
        return new SelfStudyAnswerResultDto(
            SelfStudyViews.Item(item, reported.Contains(item.QuestionVersionId), session.PracticeLevel),
            session.Status, session.Items.Count(i => i.AnsweredAt is not null), session.CorrectCount, session.EndedAt);
    }

    /// <summary>The chosen keys in the order the question shows them; refused when they are not an answer to this question.</summary>
    private static List<string> Chosen(IReadOnlyList<string> keys, QuestionSnapshot question)
    {
        var chosen = keys.ToHashSet(StringComparer.Ordinal);
        var known = question.Options.Select(o => o.Key).Where(chosen.Contains).ToList();
        if (chosen.Count != keys.Count || known.Count != chosen.Count)
            throw new ValidationException(nameof(AnswerSelfStudyItemCommand.SelectedKeys),
                "Choose from the options of this question, each once.");
        if (known.Count == 0 || question.Type == "SingleChoice" && known.Count != 1)
            throw new ValidationException(nameof(AnswerSelfStudyItemCommand.SelectedKeys), "Choose one option.");
        return known;
    }
}
