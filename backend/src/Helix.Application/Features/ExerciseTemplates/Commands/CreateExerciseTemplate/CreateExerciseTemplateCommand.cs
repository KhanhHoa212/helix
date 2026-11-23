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

namespace Helix.Application.Features.ExerciseTemplates.Commands.CreateExerciseTemplate;

public record CreateExerciseTemplateCommand(
    string Title,
    int SkillAreaId,
    string? DraftJson = null) : IRequest<ExerciseTemplateDto>;

public class CreateExerciseTemplateCommandHandler : IRequestHandler<CreateExerciseTemplateCommand, ExerciseTemplateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public CreateExerciseTemplateCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ExerciseTemplateDto> Handle(CreateExerciseTemplateCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can create exercise templates.");
        }

        var skill = await _context.SkillAreas
            .AsNoTracking()
            .SingleOrDefaultAsync(s => s.Id == request.SkillAreaId, cancellationToken);

        if (skill is null)
        {
            throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        }

        var draft = ExerciseTemplateDraft.Parse(request.DraftJson);
        if (draft.Questions.Any(q => q.Audio is not null))
            throw new ValidationException("DraftJson", "Save an assignment to the library to include its uploaded audio.");
        var template = new ExerciseTemplate
        {
            OwnerId = actor.Id,
            Title = request.Title.Trim(),
            SkillAreaId = request.SkillAreaId,
            Status = "ready",
            DraftJson = ExerciseJson.Write(draft),
            PagesJson = "[]",
            QuestionImagesJson = "{}",
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        _context.ExerciseTemplates.Add(template);
        await _context.SaveChangesAsync(cancellationToken);

        return new ExerciseTemplateDto(
            template.Id,
            template.Title,
            template.SkillAreaId,
            skill.Name,
            template.Status,
            draft.Questions.Count,
            template.CreatedAt,
            template.UpdatedAt);
    }
}
