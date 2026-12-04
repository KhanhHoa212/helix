using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy.Commands;

/// <summary>Tells the coordinators an answered question looks wrong. One report per question, a few per day.</summary>
public sealed record ReportSelfStudyQuestionCommand(long ItemId, string Reason, string? Note = null) : IRequest;

public sealed class ReportSelfStudyQuestionCommandValidator : AbstractValidator<ReportSelfStudyQuestionCommand>
{
    public ReportSelfStudyQuestionCommandValidator()
    {
        RuleFor(x => x.ItemId).GreaterThan(0);
        RuleFor(x => x.Reason).Must(reason => SelfStudyReportReasons.All.Contains(reason)).WithMessage("Choose a reason.");
        RuleFor(x => x.Note).MaximumLength(SelfStudyPolicy.Default.MaxReportNoteLength);
    }
}

public sealed class ReportSelfStudyQuestionCommandHandler : IRequestHandler<ReportSelfStudyQuestionCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public ReportSelfStudyQuestionCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task Handle(ReportSelfStudyQuestionCommand request, CancellationToken cancellationToken)
    {
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        var now = SelfStudyAccess.Now(_clock);
        var today = ActivityDayCalculator.DayOf(now);
        var dayStart = new DateTimeOffset(today.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime();

        // Under the student's lock, so two taps cannot both pass the daily limit.
        await _context.ExecuteSelfStudyAsync(studentId, async token =>
        {
            var item = await _context.SelfStudyItems.AsNoTracking()
                .Where(i => i.Id == request.ItemId && i.Session.StudentId == studentId)
                .Select(i => new { i.Id, i.QuestionVersionId, i.AnsweredAt })
                .FirstOrDefaultAsync(token) ?? throw new NotFoundException("Question not found.");
            if (item.AnsweredAt is null)
                throw new ConflictException("Answer the question before reporting it.", SelfStudyCodes.NotAnswered);

            if (await _context.SelfStudyQuestionReports.AsNoTracking()
                    .AnyAsync(r => r.StudentId == studentId && r.QuestionVersionId == item.QuestionVersionId, token))
                throw new ConflictException("You have already reported this question.", SelfStudyCodes.AlreadyReported);
            if (await _context.SelfStudyQuestionReports.AsNoTracking()
                    .CountAsync(r => r.StudentId == studentId && r.CreatedAt >= dayStart, token)
                >= SelfStudyPolicy.Default.MaxReportsPerDay)
                throw new ConflictException("You have sent the most reports allowed for today.", SelfStudyCodes.ReportLimit);

            _context.SelfStudyQuestionReports.Add(new SelfStudyQuestionReport
            {
                ItemId = item.Id,
                StudentId = studentId,
                QuestionVersionId = item.QuestionVersionId,
                Reason = request.Reason,
                Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim(),
                Status = SelfStudyReportStatuses.Open,
                CreatedAt = now,
            });
            await _context.SaveChangesAsync(token);
        }, cancellationToken);
    }
}
