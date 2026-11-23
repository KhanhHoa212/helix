using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiFeedback.Queries.GetFeedbackVersionHistory;

public class GetFeedbackVersionHistoryQueryHandler
    : IRequestHandler<GetFeedbackVersionHistoryQuery, IReadOnlyList<FeedbackVersionDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetFeedbackVersionHistoryQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<FeedbackVersionDto>> Handle(
        GetFeedbackVersionHistoryQuery request,
        CancellationToken cancellationToken)
    {
        await ExerciseAccess.MentorAsync(_context, _currentUser, request.AssignmentId, true, cancellationToken);

        var feedback = await _context.ExerciseQuestionFeedbacks
            .AsNoTracking()
            .SingleOrDefaultAsync(
                f => f.AssignmentId == request.AssignmentId && f.QuestionId == request.QuestionId,
                cancellationToken);

        if (feedback == null)
        {
            throw new NotFoundException(nameof(ExerciseQuestionFeedback), $"{request.AssignmentId}/{request.QuestionId}");
        }

        var pageSize = Math.Clamp(request.PageSize ?? 50, 1, 100);
        var pageNumber = Math.Max(request.PageNumber ?? 1, 1);
        var skip = ((long)pageNumber - 1) * pageSize;

        // EF Core Skip accepts Int32. A very large page number can overflow the
        // offset calculation; no result can exist beyond Int32.MaxValue rows.
        if (skip > int.MaxValue)
        {
            return Array.Empty<FeedbackVersionDto>();
        }

        var versions = await _context.ExerciseQuestionFeedbackVersions
            .AsNoTracking()
            .Include(v => v.Changer)
            .Where(v => v.FeedbackId == feedback.Id)
            .OrderBy(v => v.VersionNumber)
            .Skip((int)skip)
            .Take(pageSize)
            .Select(v => new FeedbackVersionDto(
                v.VersionNumber,
                v.ContentJson,
                v.StatusSnapshot,
                v.SourceSnapshot,
                v.ChangedBy,
                v.Changer != null ? v.Changer.FullName : string.Empty,
                v.ChangeType,
                v.ChangeNote,
                v.CreatedAt
            ))
            .ToListAsync(cancellationToken);

        return versions;
    }
}
