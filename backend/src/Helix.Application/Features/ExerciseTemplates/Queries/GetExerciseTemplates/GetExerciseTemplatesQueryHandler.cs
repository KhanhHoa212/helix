using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.ExerciseTemplates.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ExerciseTemplates.Queries.GetExerciseTemplates;

public class GetExerciseTemplatesQueryHandler : IRequestHandler<GetExerciseTemplatesQuery, PagedResponse<ExerciseTemplateDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetExerciseTemplatesQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<ExerciseTemplateDto>> Handle(GetExerciseTemplatesQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can access exercise templates.");
        }

        var query = _context.ExerciseTemplates
            .AsNoTracking()
            .Where(t => t.OwnerId == actor.Id);

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var search = request.Search.Trim().ToLowerInvariant();
            query = query.Where(t => t.Title.ToLower().Contains(search));
        }

        if (request.SkillAreaId.HasValue)
        {
            query = query.Where(t => t.SkillAreaId == request.SkillAreaId.Value);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderByDescending(t => t.UpdatedAt)
            .ThenByDescending(t => t.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(t => new
            {
                t.Id,
                t.Title,
                t.SkillAreaId,
                SkillAreaName = t.SkillArea.Name,
                t.Status,
                t.DraftJson,
                t.CreatedAt,
                t.UpdatedAt,
                t.Failure
            })
            .ToListAsync(cancellationToken);

        var items = rows.Select(r =>
        {
            var count = 0;
            if (!string.IsNullOrWhiteSpace(r.DraftJson))
            {
                try
                {
                    count = ExerciseJson.Draft(r.DraftJson).Questions.Count;
                }
                catch
                {
                    count = 0;
                }
            }

            return new ExerciseTemplateDto(
                r.Id,
                r.Title,
                r.SkillAreaId,
                r.SkillAreaName,
                r.Status,
                count,
                r.CreatedAt,
                r.UpdatedAt,
                r.Failure);
        }).ToList();

        return new PagedResponse<ExerciseTemplateDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
