using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.ExerciseTemplates.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ExerciseTemplates.Commands.RetryExerciseTemplate;

public record RetryExerciseTemplateCommand(long Id) : IRequest<ExerciseTemplateDto>;

public class RetryExerciseTemplateCommandHandler : IRequestHandler<RetryExerciseTemplateCommand, ExerciseTemplateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly ILogger<RetryExerciseTemplateCommandHandler> _logger;

    public RetryExerciseTemplateCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        ILogger<RetryExerciseTemplateCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _logger = logger;
    }

    public async Task<ExerciseTemplateDto> Handle(RetryExerciseTemplateCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can retry template conversion.");
        }

        var template = await _context.ExerciseTemplates
            .Include(t => t.SkillArea)
            .SingleOrDefaultAsync(t => t.Id == request.Id, cancellationToken);

        if (template is null || template.OwnerId != actor.Id)
        {
            throw new NotFoundException(nameof(ExerciseTemplate), request.Id);
        }

        if (template.Status != "failed" || string.IsNullOrWhiteSpace(template.SourceKey))
        {
            throw new ConflictException("Only failed templates with a source file can be retried.");
        }

        template.Status = "queued";
        template.Failure = null;
        template.ProcessingStartedAt = null;
        template.UpdatedAt = DateTimeOffset.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Re-enqueued failed exercise template {TemplateId} for worker conversion", template.Id);

        return new ExerciseTemplateDto(
            template.Id,
            template.Title,
            template.SkillAreaId,
            template.SkillArea.Name,
            template.Status,
            0,
            template.CreatedAt,
            template.UpdatedAt);
    }
}
