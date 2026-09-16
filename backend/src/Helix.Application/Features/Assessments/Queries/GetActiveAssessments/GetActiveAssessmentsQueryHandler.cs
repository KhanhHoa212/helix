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

        IQueryable<Domain.Entities.Assessment> query = _context.Assessments.AsNoTracking()
            .Where(a => a.Status == AssessmentStatus.Published);

        if (actor.Role == UserRole.Student)
        {
            // Placement open to all students; class tests only for enrolled classes.
            var myClassIds = await _context.Enrollments.AsNoTracking()
                .Where(e => e.StudentId == actor.Id && e.Status == EnrollmentStatus.Active)
                .Select(e => e.ClassId)
                .ToListAsync(cancellationToken);

            query = query.Where(a =>
                a.Purpose == AssessmentPurpose.Placement ||
                (a.Purpose == AssessmentPurpose.ClassTest && a.ClassId.HasValue && myClassIds.Contains(a.ClassId.Value)));
        }

        return await query
            .OrderByDescending(a => a.CreatedAt)
            .Select(a => new AssessmentDto(
                a.Id, a.Title, a.Purpose, a.Status, a.BankId, a.ClassId,
                a.TimeLimitMinutes, a.MaxAttempts,
                a.AssessmentQuestions.Count, a.CreatedAt, a.UpdatedAt))
            .ToListAsync(cancellationToken);
    }
}
