using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetActiveAssessments;

public class GetActiveAssessmentsQueryHandler : IRequestHandler<GetActiveAssessmentsQuery, IReadOnlyList<AssessmentDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetActiveAssessmentsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<AssessmentDto>> Handle(GetActiveAssessmentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var now = DateTimeOffset.UtcNow;

        IQueryable<Domain.Entities.Assessment> query = _context.Assessments.AsNoTracking()
            .Where(a => a.Status == AssessmentStatus.Published);

        if(await _context.HasCatalogAuthoringSchemaAsync(cancellationToken))
            query=query.Where(a=>!_context.AssessmentDeliveryConfigs.Any(c=>c.AssessmentId==a.Id));

        if (actor.Role == UserRole.Student)
        {
            if(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(_context,cancellationToken))
                query=query.Where(a=>a.Attempts.Any(t=>t.StudentId==actor.Id));
            var studentProgramIds = await _context.Enrollments.AsNoTracking()
                .Where(e => e.StudentId == actor.Id && e.Status == EnrollmentStatus.Active)
                .Select(e => e.Class.Course.ProgramId)
                .Distinct()
                .ToListAsync(cancellationToken);

            // This endpoint feeds the Placement entry point. Keep a student's
            // own in-progress/final attempt visible after the deadline so the
            // UI can resume it or open its result. Other students must still
            // see only currently open placement assessments.
            query = query.Where(a => a.Purpose == AssessmentPurpose.Placement
                && (a.Deadline == null || a.Deadline > now
                    || a.Attempts.Any(t => t.StudentId == actor.Id))
                && (a.ProgramId == null
                    || studentProgramIds.Contains(a.ProgramId.Value)
                    || a.Attempts.Any(t => t.StudentId == actor.Id)));
        }
        else
        {
            query = query.Where(a => a.Deadline == null || a.Deadline > now);
        }

        var items = await query
            .OrderByDescending(a => a.CreatedAt)
            .Select(a => new AssessmentDto(
                a.Id, a.Title, a.Purpose, a.Status, a.BankId, a.ClassId,
                a.TimeLimitMinutes, a.MaxAttempts,
                a.AssessmentQuestions.Count,
                a.Purpose != AssessmentPurpose.Placement && a.IsStaged,
                a.CreatedAt, a.UpdatedAt,
                null, null,
                a.ProgramId,
                a.Program != null ? a.Program.Name : null))
            .ToListAsync(cancellationToken);

        if (actor.Role != UserRole.Student || items.Count == 0)
        {
            return items;
        }

        var assessmentIds = items.Select(a => a.Id).ToList();
        var attempts = await _context.AssessmentAttempts.AsNoTracking()
            .Where(t => t.StudentId == actor.Id && assessmentIds.Contains(t.AssessmentId))
            .OrderByDescending(t => t.CreatedAt)
            .Select(t => new { t.AssessmentId, t.Id, t.Status })
            .ToListAsync(cancellationToken);
        var latestAttemptByAssessment = attempts
            .GroupBy(t => t.AssessmentId)
            .ToDictionary(g => g.Key, g => g.First());

        return items.Select(item => latestAttemptByAssessment.TryGetValue(item.Id, out var attempt)
            ? item with { StudentAttemptId = attempt.Id, StudentAttemptStatus = attempt.Status }
            : item).ToList();
    }
}
