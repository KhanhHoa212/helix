using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond;
using Helix.Application.Features.Vocabulary.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Vocabulary.Commands;

/// <summary>Opens a flashcard sitting for one lesson.</summary>
public sealed record StartVocabStudyCommand(int List, int Lesson) : IRequest<VocabStudyStateDto>;

/// <summary>A heartbeat sent while the student actually works through the cards.</summary>
public sealed record PingVocabStudyCommand(Guid SessionId) : IRequest<VocabStudyStateDto>;

public sealed class StartVocabStudyCommandValidator : AbstractValidator<StartVocabStudyCommand>
{
    public StartVocabStudyCommandValidator() =>
        RuleFor(x => x).Must(x => VocabularyBank.IsLesson(x.List, x.Lesson)).WithMessage("Unknown lesson.");
}

public sealed class StartVocabStudyCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<StartVocabStudyCommand, VocabStudyStateDto>
{
    public async Task<VocabStudyStateDto> Handle(StartVocabStudyCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var today = VocabState.Today(clock.UtcNow);
        VocabStudySession? session = null;

        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            if (await VocabState.DoneTodayAsync(context, studentId, request.List, request.Lesson, today, token))
                throw new ConflictException("You aced this lesson today. Come back tomorrow to review it.", "VOCAB_DONE_TODAY");
            session = new VocabStudySession
            {
                Id = Guid.NewGuid(), StudentId = studentId, ListNo = request.List, LessonNo = request.Lesson,
                StudyDate = today, StartedAt = now, LastActivityAt = now,
            };
            context.VocabStudySessions.Add(session);
            await context.SaveChangesAsync(token);
        }, cancellationToken);

        return await VocabStudyState.ReadAsync(context, session!, 0, null, today, cancellationToken);
    }
}

public sealed class PingVocabStudyCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<PingVocabStudyCommand, VocabStudyStateDto>
{
    public async Task<VocabStudyStateDto> Handle(PingVocabStudyCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var today = VocabState.Today(clock.UtcNow);
        VocabStudySession? session = null;
        var credited = 0;
        int? balance = null;

        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            session = await context.VocabStudySessions
                .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, token)
                ?? throw new NotFoundException("This study session was not found.");
            if (session.StudyDate != today)
                throw new ConflictException("A new day has started. Open the lesson again to keep earning.", "VOCAB_SESSION_EXPIRED");

            var since = now - session.LastActivityAt;
            if (since.TotalSeconds >= VocabRules.MinPingGapSeconds)
            {
                // Several tabs may study at once, but the same wall-clock second earns only once.
                var latestOther = await context.VocabStudySessions.AsNoTracking()
                    .Where(s => s.StudentId == studentId && s.StudyDate == today && s.Id != session.Id)
                    .MaxAsync(s => (DateTimeOffset?)s.LastActivityAt, token);
                var latestActivity = latestOther is { } other && other > session.LastActivityAt
                    ? other : session.LastActivityAt;
                var done = await VocabState.DoneTodayAsync(context, studentId, session.ListNo, session.LessonNo, today, token);
                if (!done) session.ActiveSeconds = checked(session.ActiveSeconds + VocabRules.PingCredit(since, now - latestActivity));
                session.LastActivityAt = now;

                var others = await context.VocabStudySessions.AsNoTracking()
                    .Where(s => s.StudentId == studentId && s.StudyDate == today && s.ListNo == session.ListNo &&
                                s.LessonNo == session.LessonNo && s.Id != session.Id)
                    .SumAsync(s => s.RewardedMinutes, token);
                session.RewardedMinutes = Math.Max(session.RewardedMinutes, VocabRules.RewardedMinutes(session.ActiveSeconds, others));
            }

            // Save first: paying reads banked coins from the database, inside this same transaction.
            await context.SaveChangesAsync(token);
            var dolphin = await context.StudentDolphins.FirstOrDefaultAsync(d => d.StudentId == studentId, token);
            if (dolphin is not null)
            {
                credited = await VocabRewards.PayAsync(context, dolphin, [], token);
                balance = dolphin.CoinBalance;
            }
            await context.SaveChangesAsync(token);
        }, cancellationToken);

        return await VocabStudyState.ReadAsync(context, session!, credited, balance, today, cancellationToken);
    }
}

internal static class VocabStudyState
{
    public static async Task<VocabStudyStateDto> ReadAsync(IApplicationDbContext context, VocabStudySession session,
        int credited, int? balance, DateOnly today, CancellationToken token)
    {
        var minutesToday = await context.VocabStudySessions.AsNoTracking()
            .Where(s => s.StudentId == session.StudentId && s.StudyDate == today && s.ListNo == session.ListNo &&
                        s.LessonNo == session.LessonNo)
            .SumAsync(s => s.RewardedMinutes, token);
        if (balance is null)
            balance = await context.StudentDolphins.AsNoTracking()
                .Where(d => d.StudentId == session.StudentId).Select(d => (int?)d.CoinBalance).FirstOrDefaultAsync(token);
        var pending = await VocabRewards.PendingAsync(context, session.StudentId, token);
        return new VocabStudyStateDto(session.Id, session.ActiveSeconds, session.RewardedMinutes,
            session.RewardedMinutes * VocabRules.StudyCoinsPerMinute,
            Math.Max(0, VocabRules.MaxStudyMinutesPerLessonPerDay - minutesToday), credited, pending, balance);
    }
}
