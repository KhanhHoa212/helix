using FluentValidation;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessions;

public sealed record GetStudentAiPracticeSessionsQuery(
    int PageNumber = 1,
    int PageSize = 10,
    string? Status = null) : IRequest<PagedResponse<StudentAiPracticeSessionSummaryDto>>;

public sealed class GetStudentAiPracticeSessionsQueryValidator : AbstractValidator<GetStudentAiPracticeSessionsQuery>
{
    public GetStudentAiPracticeSessionsQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
    }
}

public sealed class GetStudentAiPracticeSessionsQueryHandler
    : IRequestHandler<GetStudentAiPracticeSessionsQuery, PagedResponse<StudentAiPracticeSessionSummaryDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetStudentAiPracticeSessionsQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<StudentAiPracticeSessionSummaryDto>> Handle(
        GetStudentAiPracticeSessionsQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var page = Math.Max(1, request.PageNumber);
        var size = Math.Clamp(request.PageSize, 1, 100);

        var query = _context.AiPracticeSessions
            .AsNoTracking()
            .Where(s => s.StudentId == studentId);

        if (!string.IsNullOrWhiteSpace(request.Status))
        {
            var normalized = request.Status.Trim();
            query = query.Where(s => s.Status == normalized);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(s => s.CreatedAt)
            .ThenByDescending(s => s.Id)
            .Skip((page - 1) * size)
            .Take(size)
            .Select(s => new StudentAiPracticeSessionSummaryDto(
                s.Id,
                s.ScenarioId,
                s.ScenarioTitle,
                s.AiRole,
                s.CefrLevel,
                s.TargetSkillName,
                s.Status,
                s.OverallScore,
                s.Turns.Count,
                s.CreatedAt,
                s.CompletedAt))
            .ToListAsync(cancellationToken);

        return new PagedResponse<StudentAiPracticeSessionSummaryDto>
        {
            Items = items,
            PageNumber = page,
            PageSize = size,
            TotalCount = totalCount
        };
    }
}
