using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.GeneratePractice;

/// <summary>
/// Student self-practice: random Public questions with quarantine —
/// excludes Public questions used in the student's active ClassTests
/// and never touches PlacementOnly bank.
/// </summary>
public class GeneratePracticeCommandHandler : IRequestHandler<GeneratePracticeCommand, AssessmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GeneratePracticeCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AssessmentDto> Handle(GeneratePracticeCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        AssessmentAccess.RequireStudent(actor);

        // Student's classes with still-active class tests (quarantine scope).
        var quarantinedQuestionIds = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join a in _context.Assessments.AsNoTracking() on aq.AssessmentId equals a.Id
            join e in _context.Enrollments.AsNoTracking() on a.ClassId equals e.ClassId
            where a.Purpose == AssessmentPurpose.ClassTest
                && a.Status == AssessmentStatus.Published
                && e.StudentId == actor.Id
                && e.Status == EnrollmentStatus.Active
                && (a.Deadline == null || a.Deadline > DateTimeOffset.UtcNow)
            select aq.QuestionId)
            .Distinct()
            .ToListAsync(cancellationToken);

        var quarantined = quarantinedQuestionIds.ToHashSet();

        var pool = await _context.Questions.AsNoTracking()
            .Where(q => q.IsActive
                && q.Visibility == QuestionVisibility.Public
                && request.SkillAreaIds.Contains(q.SkillAreaId)
                && q.Level == request.Level)
            .Select(q => q.Id)
            .ToListAsync(cancellationToken);

        var eligible = pool.Where(id => !quarantined.Contains(id)).ToList();

        if (eligible.Count < request.QuestionCount)
        {
            throw new ConflictException("Not enough practice questions available for the selected criteria.");
        }

        var picked = eligible.OrderBy(_ => Guid.NewGuid()).Take(request.QuestionCount).ToList();

        // Reuse (or create) the student's personal practice bank.
        var bank = await _context.QuestionBanks
            .FirstOrDefaultAsync(b => b.Type == BankType.Practice && b.OwnerId == actor.Id, cancellationToken);

        if (bank is null)
        {
            bank = new QuestionBank { Name = "My Practice", Type = BankType.Practice, OwnerId = actor.Id };
            _context.QuestionBanks.Add(bank);
            await _context.SaveChangesAsync(cancellationToken);
        }

        var assessment = new Assessment
        {
            Title = $"Practice {DateTimeOffset.UtcNow:yyyy-MM-dd HH:mm}",
            Purpose = AssessmentPurpose.Practice,
            Status = AssessmentStatus.Published,
            BankId = bank.Id,
            TimeLimitMinutes = request.TimeLimitMinutes,
            MaxAttempts = 1,
            CreatedBy = actor.Id
        };
        _context.Assessments.Add(assessment);
        await _context.SaveChangesAsync(cancellationToken);

        var order = 0;
        foreach (var qid in picked)
        {
            _context.AssessmentQuestions.Add(new AssessmentQuestion
            {
                AssessmentId = assessment.Id,
                QuestionId = qid,
                Order = order++
            });
        }

        await _context.SaveChangesAsync(cancellationToken);

        return new AssessmentDto(assessment.Id, assessment.Title, assessment.Purpose, assessment.Status,
            assessment.BankId, null, assessment.TimeLimitMinutes, 1, picked.Count, assessment.IsStaged, assessment.CreatedAt, assessment.UpdatedAt);
    }
}
