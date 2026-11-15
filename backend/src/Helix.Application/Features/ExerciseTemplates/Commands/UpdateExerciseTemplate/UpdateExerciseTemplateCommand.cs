using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Files;
using Helix.Application.Features.ExerciseTemplates.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ExerciseTemplates.Commands.UpdateExerciseTemplate;

public record UpdateExerciseTemplateCommand(
    long Id,
    string Title,
    int SkillAreaId,
    string DraftJson,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<ExerciseTemplateDto>;

public class UpdateExerciseTemplateCommandHandler : IRequestHandler<UpdateExerciseTemplateCommand, ExerciseTemplateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public UpdateExerciseTemplateCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ExerciseTemplateDto> Handle(UpdateExerciseTemplateCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can update exercise templates.");
        }

        var template = await _context.ExerciseTemplates
            .Include(t => t.SkillArea)
            .SingleOrDefaultAsync(t => t.Id == request.Id, cancellationToken);

        if (template is null || template.OwnerId != actor.Id)
        {
            throw new NotFoundException(nameof(ExerciseTemplate), request.Id);
        }

        if (template.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The template was updated by another request. Refresh and try again.");
        }

        if (template.Status is "queued" or "processing")
            throw new ConflictException("Wait for conversion to finish before editing the template.");

        var draft = ExerciseTemplateDraft.Parse(request.DraftJson);
        var existingAudio = ExerciseJson.Draft(template.DraftJson).Questions.Where(q => q.Audio is not null)
            .Select(q => q.Audio!).ToHashSet();
        if (draft.Questions.Any(q => q.Audio is not null && !existingAudio.Contains(q.Audio)))
            throw new ValidationException("DraftJson", "Template audio must come from this template's saved files.");
        var skillName = template.SkillArea.Name;

        if (template.SkillAreaId != request.SkillAreaId)
        {
            var skill = await _context.SkillAreas.AsNoTracking().SingleOrDefaultAsync(s => s.Id == request.SkillAreaId, cancellationToken);
            if (skill is null) throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
            template.SkillAreaId = request.SkillAreaId;
            skillName = skill.Name;
        }

        template.Title = request.Title.Trim();
        var retainedAudio = draft.Questions.Where(q => q.Audio is not null).Select(q => q.Audio!.StorageKey).ToHashSet(StringComparer.Ordinal);
        FileStorageCleanup.EnqueueAssignmentFiles(_context, existingAudio.Select(a => a.StorageKey).Where(key => !retainedAudio.Contains(key)));
        template.DraftJson = ExerciseJson.Write(draft);
        template.UpdatedAt = DateTimeOffset.UtcNow;

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            throw new ConflictException("The template was updated by another request. Refresh and try again.", ex);
        }

        return new ExerciseTemplateDto(
            template.Id,
            template.Title,
            template.SkillAreaId,
            skillName,
            template.Status,
            draft.Questions.Count,
            template.CreatedAt,
            template.UpdatedAt);
    }

}
