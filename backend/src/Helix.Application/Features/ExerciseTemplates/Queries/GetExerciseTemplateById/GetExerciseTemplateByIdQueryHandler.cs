using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.ExerciseTemplates.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ExerciseTemplates.Queries.GetExerciseTemplateById;

public class GetExerciseTemplateByIdQueryHandler : IRequestHandler<GetExerciseTemplateByIdQuery, ExerciseTemplateDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetExerciseTemplateByIdQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ExerciseTemplateDetailDto> Handle(GetExerciseTemplateByIdQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can access exercise templates.");
        }

        var template = await _context.ExerciseTemplates
            .AsNoTracking()
            .Include(t => t.SkillArea)
            .SingleOrDefaultAsync(t => t.Id == request.Id, cancellationToken);

        if (template is null || template.OwnerId != actor.Id)
        {
            throw new NotFoundException(nameof(ExerciseTemplate), request.Id);
        }

        var count = 0;
        if (!string.IsNullOrWhiteSpace(template.DraftJson))
        {
            try
            {
                count = ExerciseJson.Draft(template.DraftJson).Questions.Count;
            }
            catch
            {
                count = 0;
            }
        }

        return new ExerciseTemplateDetailDto(
            template.Id,
            template.Title,
            template.SkillAreaId,
            template.SkillArea.Name,
            template.Status,
            count,
            template.DraftJson,
            template.PagesJson,
            template.QuestionImagesJson,
            template.SourceName,
            template.CreatedAt,
            template.UpdatedAt,
            template.Failure);
    }
}
