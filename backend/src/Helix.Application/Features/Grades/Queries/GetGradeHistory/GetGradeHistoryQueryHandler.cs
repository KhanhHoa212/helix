using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Grades.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Grades.Queries.GetGradeHistory;

public class GetGradeHistoryQueryHandler : IRequestHandler<GetGradeHistoryQuery, IReadOnlyCollection<GradeDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetGradeHistoryQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyCollection<GradeDto>> Handle(GetGradeHistoryQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var submission = await _context.Submissions
            .AsNoTracking()
            .Where(item => item.Id == request.SubmissionId)
            .Select(item => new { item.Id, MentorId = item.Assignment.Class.MentorId })
            .SingleOrDefaultAsync(cancellationToken);

        if (submission is null)
        {
            throw new NotFoundException(nameof(Submission), request.SubmissionId);
        }

        if (actor.Role != UserRole.Mentor || submission.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may view grade history.");
        }

        return await _context.Grades
            .AsNoTracking()
            .Where(item => item.SubmissionId == request.SubmissionId)
            .OrderByDescending(item => item.GradedAt)
            .ThenByDescending(item => item.Id)
            .Select(item => new GradeDto(
                item.Id, item.SubmissionId, item.Score, item.Feedback, item.IsCurrent,
                item.ChangeReason, item.GradedBy, item.GradedAt))
            .ToListAsync(cancellationToken);
    }
}
