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

/// <summary>Builds a fresh memory test for a lesson the student has just studied.</summary>
public sealed record StartVocabTestCommand(int List, int Lesson) : IRequest<VocabTestDto>;

/// <summary>Records one answer. Each question can be answered once, and the reply says whether it was right.</summary>
public sealed record AnswerVocabQuestionCommand(Guid AttemptId, int QuestionId, int? Choice, string? Text) : IRequest<VocabAnswerResultDto>;

/// <summary>Closes the test, scores it and pays its coins.</summary>
public sealed record FinishVocabTestCommand(Guid AttemptId) : IRequest<VocabTestResultDto>;

public sealed class StartVocabTestCommandValidator : AbstractValidator<StartVocabTestCommand>
{
    public StartVocabTestCommandValidator() =>
        RuleFor(x => x).Must(x => VocabularyBank.IsLesson(x.List, x.Lesson)).WithMessage("Unknown lesson.");
}

public sealed class AnswerVocabQuestionCommandValidator : AbstractValidator<AnswerVocabQuestionCommand>
{
    public AnswerVocabQuestionCommandValidator()
    {
        RuleFor(x => x.QuestionId).InclusiveBetween(1, VocabularyBank.WordsPerLesson);
        RuleFor(x => x.Choice).InclusiveBetween(0, 3).When(x => x.Choice is not null);
        RuleFor(x => x.Text).MaximumLength(60);
        RuleFor(x => x).Must(x => x.Choice is not null || !string.IsNullOrWhiteSpace(x.Text)).WithMessage("Choose or type an answer.");
    }
}

public sealed class StartVocabTestCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<StartVocabTestCommand, VocabTestDto>
{
    public async Task<VocabTestDto> Handle(StartVocabTestCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var today = VocabState.Today(clock.UtcNow);
        VocabTestAttempt? attempt = null;
        List<VocabQuestion> questions = [];
        var alreadyToday = 0;

        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            if (await VocabState.DoneTodayAsync(context, studentId, request.List, request.Lesson, today, token))
                throw new ConflictException("You aced this lesson today. Come back tomorrow to review it.", "VOCAB_DONE_TODAY");
            alreadyToday = await VocabState.TestCoinsTodayAsync(context, studentId, request.List, request.Lesson, today, token);
            questions = VocabQuestions.Build(request.List, request.Lesson, Random.Shared);
            attempt = new VocabTestAttempt
            {
                Id = Guid.NewGuid(), StudentId = studentId, ListNo = request.List, LessonNo = request.Lesson,
                StudyDate = today, QuestionsJson = VocabQuestions.Serialize(questions),
                QuestionCount = questions.Count, StartedAt = now,
            };
            context.VocabTestAttempts.Add(attempt);
            await context.SaveChangesAsync(token);
        }, cancellationToken);

        return new VocabTestDto(attempt!.Id, attempt.ListNo, attempt.LessonNo,
            questions.Select(q => new VocabQuestionDto(q.Id, q.Kind, q.Prompt, q.Hint, q.Sentence, q.SentenceVi, q.Speak, q.Options)).ToList(),
            alreadyToday, VocabRules.MaxTestCoins(questions.Count), now.AddMinutes(VocabRules.AttemptLifetimeMinutes));
    }
}

public sealed class AnswerVocabQuestionCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<AnswerVocabQuestionCommand, VocabAnswerResultDto>
{
    public async Task<VocabAnswerResultDto> Handle(AnswerVocabQuestionCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        VocabQuestion? question = null;
        List<VocabQuestion> questions = [];

        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var attempt = await VocabAttempts.RequireAsync(context, studentId, request.AttemptId, token);
            if (attempt.Finished)
                throw new ConflictException("This test is already finished.", "VOCAB_TEST_FINISHED");
            if (now > attempt.StartedAt.AddMinutes(VocabRules.AttemptLifetimeMinutes))
                throw new ConflictException("This test has expired. Start a new one.", "VOCAB_TEST_EXPIRED");

            questions = VocabQuestions.Deserialize(attempt.QuestionsJson);
            question = questions.FirstOrDefault(q => q.Id == request.QuestionId)
                ?? throw new NotFoundException("This question was not found.");
            if (question.Answered)
                throw new ConflictException("This question has already been answered.", "VOCAB_ALREADY_ANSWERED");

            question.Choice = request.Choice;
            question.Text = request.Text?.Trim();
            question.Correct = VocabQuestions.Grade(question, request.Choice, request.Text);
            question.AnsweredAt = now;
            attempt.QuestionsJson = VocabQuestions.Serialize(questions);
            attempt.CorrectCount = questions.Count(q => q.Correct == true);
            await context.SaveChangesAsync(token);
        }, cancellationToken);

        var word = VocabularyBank.Find(question!.WordKey)!;
        var progress = await VocabState.ProgressAsync(context, studentId, [word.Key], cancellationToken);
        return new VocabAnswerResultDto(question.Id, question.Correct == true, question.CorrectOption, question.CorrectText,
            VocabState.Word(word, progress.GetValueOrDefault(word.Key)),
            questions.Count(q => q.Answered), questions.Count(q => q.Correct == true));
    }
}

public sealed class FinishVocabTestCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<FinishVocabTestCommand, VocabTestResultDto>
{
    public async Task<VocabTestResultDto> Handle(FinishVocabTestCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        VocabTestAttempt? attempt = null;
        List<VocabQuestion> questions = [];
        var raw = 0;
        var alreadyToday = 0;
        var tooFast = false;
        var expired = false;
        var credited = 0;
        int? balance = null;

        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            attempt = await VocabAttempts.RequireAsync(context, studentId, request.AttemptId, token);
            questions = VocabQuestions.Deserialize(attempt.QuestionsJson);
            var correct = questions.Count(q => q.Correct == true);
            raw = VocabRules.TestCoins(correct, attempt.QuestionCount);

            if (!attempt.Finished)
            {
                alreadyToday = await VocabState.TestCoinsTodayAsync(context, studentId, attempt.ListNo, attempt.LessonNo, attempt.StudyDate, token);
                var lastAnswer = questions.Where(q => q.AnsweredAt is not null).Select(q => q.AnsweredAt!.Value).DefaultIfEmpty(now).Max();
                tooFast = (lastAnswer - attempt.StartedAt).TotalSeconds < attempt.QuestionCount * VocabRules.MinSecondsPerQuestion;
                expired = now > attempt.StartedAt.AddMinutes(VocabRules.AttemptLifetimeMinutes + 5);

                attempt.Finished = true;
                attempt.FinishedAt = now;
                attempt.CorrectCount = correct;
                attempt.Perfect = correct == attempt.QuestionCount;
                attempt.Coins = tooFast || expired ? 0 : VocabRules.TopUp(raw, alreadyToday);
                attempt.Paid = attempt.Coins == 0;
                await VocabAttempts.RecordProgressAsync(context, studentId, questions, now, token);
            }
            else
            {
                alreadyToday = await VocabState.TestCoinsTodayAsync(context, studentId, attempt.ListNo, attempt.LessonNo, attempt.StudyDate, token) - attempt.Coins;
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

        var keys = questions.Select(q => q.WordKey).ToList();
        var progress = await VocabState.ProgressAsync(context, studentId, keys, cancellationToken);
        var pending = await VocabRewards.PendingAsync(context, studentId, cancellationToken);
        var review = questions.Select(q =>
        {
            var word = VocabularyBank.Find(q.WordKey)!;
            return new VocabReviewItemDto(q.Id, q.Kind, q.Correct == true, VocabState.Word(word, progress.GetValueOrDefault(word.Key)));
        }).ToList();
        var a = attempt!;
        return new VocabTestResultDto(a.Id, a.ListNo, a.LessonNo, a.CorrectCount, a.QuestionCount, a.Perfect,
            a.CorrectCount * 100 >= a.QuestionCount * VocabRules.PassPercent, VocabRules.Stars(a.CorrectCount, a.QuestionCount),
            a.Coins, raw, alreadyToday, tooFast, expired, a.Perfect, credited, pending, balance, review);
    }
}

internal static class VocabAttempts
{
    public static async Task<VocabTestAttempt> RequireAsync(IApplicationDbContext context, long studentId, Guid attemptId,
        CancellationToken token) =>
        await context.VocabTestAttempts.FirstOrDefaultAsync(a => a.Id == attemptId && a.StudentId == studentId, token)
        ?? throw new NotFoundException("This test was not found.");

    /// <summary>Unanswered questions count as forgotten.</summary>
    public static async Task RecordProgressAsync(IApplicationDbContext context, long studentId,
        IReadOnlyList<VocabQuestion> questions, DateTimeOffset now, CancellationToken token)
    {
        var keys = questions.Select(q => q.WordKey).Distinct(StringComparer.Ordinal).ToArray();
        var existing = await context.VocabWordProgress
            .Where(p => p.StudentId == studentId && keys.Contains(p.WordKey))
            .ToDictionaryAsync(p => p.WordKey, StringComparer.Ordinal, token);
        foreach (var question in questions)
        {
            if (!existing.TryGetValue(question.WordKey, out var progress))
            {
                progress = new VocabWordProgress { StudentId = studentId, WordKey = question.WordKey };
                context.VocabWordProgress.Add(progress);
                existing[question.WordKey] = progress;
            }
            if (question.Correct == true)
            {
                progress.CorrectCount++;
                progress.Streak++;
            }
            else
            {
                progress.WrongCount++;
                progress.Streak = 0;
            }
            progress.LastSeenAt = now;
        }
    }
}
