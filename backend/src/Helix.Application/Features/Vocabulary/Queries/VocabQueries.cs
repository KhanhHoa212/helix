using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond;
using Helix.Application.Features.Vocabulary.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Vocabulary.Queries;

/// <summary>The 23-stage map with each lesson's stars, today's status and coins.</summary>
public sealed record GetVocabOverviewQuery : IRequest<VocabOverviewDto>;

/// <summary>A lesson's ten flashcards.</summary>
public sealed record GetVocabLessonQuery(int List, int Lesson) : IRequest<VocabLessonDto>;

/// <summary>Every word the student has been tested on, weakest first.</summary>
public sealed record GetVocabNotebookQuery : IRequest<VocabNotebookDto>;

public sealed class GetVocabLessonQueryValidator : AbstractValidator<GetVocabLessonQuery>
{
    public GetVocabLessonQueryValidator() =>
        RuleFor(x => x).Must(x => VocabularyBank.IsLesson(x.List, x.Lesson)).WithMessage("Unknown lesson.");
}

internal static class VocabSummaries
{
    private sealed record AttemptRow(int ListNo, int LessonNo, DateOnly StudyDate, int CorrectCount, int QuestionCount, bool Perfect, int Coins);
    private sealed record SessionRow(int ListNo, int LessonNo, int RewardedMinutes);

    public static async Task<List<VocabLessonSummaryDto>> ReadAsync(IApplicationDbContext context, long studentId,
        DateOnly today, int? list, IReadOnlyDictionary<string, Domain.Entities.VocabWordProgress> progress, CancellationToken token)
    {
        var attempts = await context.VocabTestAttempts.AsNoTracking()
            .Where(a => a.StudentId == studentId && a.Finished && (list == null || a.ListNo == list))
            .Select(a => new AttemptRow(a.ListNo, a.LessonNo, a.StudyDate, a.CorrectCount, a.QuestionCount, a.Perfect, a.Coins))
            .ToListAsync(token);
        var sessions = await context.VocabStudySessions.AsNoTracking()
            .Where(s => s.StudentId == studentId && s.StudyDate == today && (list == null || s.ListNo == list))
            .Select(s => new SessionRow(s.ListNo, s.LessonNo, s.RewardedMinutes))
            .ToListAsync(token);

        var lists = list is { } only ? [only] : Enumerable.Range(1, VocabularyBank.ListCount);
        var summaries = new List<VocabLessonSummaryDto>();
        foreach (var l in lists)
        {
            for (var lesson = 1; lesson <= VocabularyBank.LessonsPerList; lesson++)
            {
                var words = VocabularyBank.Lesson(l, lesson);
                var mine = attempts.Where(a => a.ListNo == l && a.LessonNo == lesson).ToList();
                var best = mine.OrderByDescending(a => a.CorrectCount).FirstOrDefault();
                var todays = mine.Where(a => a.StudyDate == today).ToList();
                summaries.Add(new VocabLessonSummaryDto(l, lesson, words.Count,
                    best?.CorrectCount ?? 0, best?.QuestionCount ?? words.Count,
                    best is null ? 0 : VocabRules.Stars(best.CorrectCount, best.QuestionCount),
                    todays.Any(a => a.Perfect), todays.Sum(a => a.Coins),
                    sessions.Where(s => s.ListNo == l && s.LessonNo == lesson).Sum(s => s.RewardedMinutes),
                    words.Count(w => progress.TryGetValue(w.Key, out var p) && p.Streak >= VocabRules.RememberedStreak)));
            }
        }
        return summaries;
    }
}

public sealed class GetVocabOverviewQueryHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<GetVocabOverviewQuery, VocabOverviewDto>
{
    public async Task<VocabOverviewDto> Handle(GetVocabOverviewQuery request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var today = VocabState.Today(clock.UtcNow);
        var progress = await VocabState.ProgressAsync(context, studentId, null, cancellationToken);
        var lessons = await VocabSummaries.ReadAsync(context, studentId, today, null, progress, cancellationToken);

        var lists = lessons.GroupBy(s => s.List).Select(g => new VocabListSummaryDto(g.Key,
            VocabularyBank.List(g.Key).Take(4).Select(w => w.Word).ToList(), g.ToList(),
            g.Sum(s => s.Stars), g.Sum(s => s.WordsRemembered), g.Sum(s => s.WordCount))).ToList();

        var coinsToday = lessons.Sum(s => s.TestCoinsToday + s.StudyMinutesToday * VocabRules.StudyCoinsPerMinute);
        var balance = await context.StudentDolphins.AsNoTracking()
            .Where(d => d.StudentId == studentId).Select(d => (int?)d.CoinBalance).FirstOrDefaultAsync(cancellationToken);
        var pending = await VocabRewards.PendingAsync(context, studentId, cancellationToken);
        return new VocabOverviewDto(lists,
            progress.Values.Count(p => p.Streak >= VocabRules.RememberedStreak), progress.Count, VocabularyBank.All.Count,
            coinsToday, pending, balance is not null, balance, Rules());
    }

    public static VocabRulesDto Rules() => new(VocabRules.StudyCoinsPerMinute, VocabRules.MaxStudyMinutesPerLessonPerDay,
        VocabRules.CoinsPerCorrect, VocabRules.PassPercent, VocabRules.PassBonus, VocabRules.PerfectBonus,
        VocabRules.MaxTestCoins(VocabularyBank.WordsPerLesson));
}

public sealed class GetVocabLessonQueryHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<GetVocabLessonQuery, VocabLessonDto>
{
    public async Task<VocabLessonDto> Handle(GetVocabLessonQuery request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var today = VocabState.Today(clock.UtcNow);
        var words = VocabularyBank.Lesson(request.List, request.Lesson);
        if (words.Count == 0) throw new NotFoundException("This lesson was not found.");
        var progress = await VocabState.ProgressAsync(context, studentId, words.Select(w => w.Key), cancellationToken);
        var summary = (await VocabSummaries.ReadAsync(context, studentId, today, request.List, progress, cancellationToken))
            .Single(s => s.Lesson == request.Lesson);
        return new VocabLessonDto(request.List, request.Lesson,
            words.Select(w => VocabState.Word(w, progress.GetValueOrDefault(w.Key))).ToList(), summary);
    }
}

public sealed class GetVocabNotebookQueryHandler(IApplicationDbContext context, ICurrentUserService user)
    : IRequestHandler<GetVocabNotebookQuery, VocabNotebookDto>
{
    public async Task<VocabNotebookDto> Handle(GetVocabNotebookQuery request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var progress = await VocabState.ProgressAsync(context, studentId, null, cancellationToken);
        var words = progress.Values
            .Select(p => (Word: VocabularyBank.Find(p.WordKey), Progress: p))
            .Where(x => x.Word is not null)
            .OrderBy(x => x.Progress.Streak >= VocabRules.RememberedStreak)
            .ThenByDescending(x => x.Progress.WrongCount - x.Progress.CorrectCount)
            .ThenBy(x => x.Word!.List).ThenBy(x => x.Word!.Order)
            .Select(x => VocabState.Word(x.Word!, x.Progress))
            .ToList();
        var remembered = words.Count(w => w.Remembered);
        return new VocabNotebookDto(words, remembered, words.Count - remembered);
    }
}
