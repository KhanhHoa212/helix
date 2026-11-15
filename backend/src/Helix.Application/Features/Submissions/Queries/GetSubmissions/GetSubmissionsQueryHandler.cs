using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissions;

public class GetSubmissionsQueryHandler : IRequestHandler<GetSubmissionsQuery, PagedResponse<SubmissionDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetSubmissionsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<SubmissionDto>> Handle(GetSubmissionsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await _context.Assignments.AsNoTracking()
            .Where(item => item.Id == request.AssignmentId)
            .Select(item => new { item.Class.MentorId, ExerciseDraftJson = item.Exercise == null ? null : item.Exercise.DraftJson })
            .SingleOrDefaultAsync(cancellationToken);
        if (assignment is null)
        {
            throw new NotFoundException("Assignment", request.AssignmentId);
        }

        if (actor.Role == UserRole.Mentor && assignment.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("The assignment is outside the mentor's assigned scope.");
        }

        if (actor.Role is not (UserRole.Mentor or UserRole.Student))
        {
            throw new ForbiddenAccessException("Only mentors and students may list submissions.");
        }

        var query = _context.Submissions.AsNoTracking().Where(item => item.AssignmentId == request.AssignmentId);
        if (actor.Role == UserRole.Student)
        {
            query = query.Where(item => item.StudentId == actor.Id);
        }
        if (request.LatestOnly)
            query = query.Where(item => !_context.Submissions.Any(newer => newer.AssignmentId == item.AssignmentId
                && newer.StudentId == item.StudentId && newer.AttemptNumber > item.AttemptNumber));
        if (request.Status.HasValue) query = query.Where(item => item.Status == request.Status.Value);
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var search = request.Search.Trim().ToLowerInvariant();
            query = query.Where(item => item.Student.FullName.ToLower().Contains(search));
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderByDescending(item => item.AttemptNumber)
            .ThenBy(item => item.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(item => new
            {
                item.ExerciseAnswersJson,
                Dto = new SubmissionDto(
                    item.Id,
                    item.AssignmentId,
                    item.Assignment.Title,
                    item.StudentId,
                    item.Student.FullName,
                    item.AttemptNumber,
                    item.TextResponse,
                    item.SubmittedAt,
                    item.Status,
                    item.Files.Select(file => new SubmissionFileDto(file.Id, file.FileName, file.FileSize)).ToList(),
                    actor.Role == UserRole.Mentor || item.Status == SubmissionStatus.Returned
                        ? item.Grades.Where(grade => grade.IsCurrent)
                            .Select(grade => new SubmissionGradeDto(
                                grade.Id, grade.Score, grade.Feedback, grade.ChangeReason, grade.GradedAt))
                            .SingleOrDefault()
                        : null,
                    item.CreatedAt,
                    item.UpdatedAt)
                {
                    ExerciseSuggestedScore = actor.Role == UserRole.Mentor ? item.ExerciseSuggestedScore : null
                }
            })
            .ToListAsync(cancellationToken);

        var items = rows.Select(row => row.Dto with
        {
            TextResponse = SubmissionAnswerText.ForRead(row.Dto.TextResponse, row.ExerciseAnswersJson, assignment.ExerciseDraftJson)
        }).ToList();

        return new PagedResponse<SubmissionDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
