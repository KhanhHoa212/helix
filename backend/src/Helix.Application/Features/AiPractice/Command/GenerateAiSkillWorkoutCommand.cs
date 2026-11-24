using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.GenerateAiSkillWorkout;

public sealed record GenerateAiSkillWorkoutCommand(long? SkillAreaId)
    : IRequest<IReadOnlyList<AiWorkoutQuestionDto>>;

public sealed class GenerateAiSkillWorkoutCommandHandler
    : IRequestHandler<GenerateAiSkillWorkoutCommand, IReadOnlyList<AiWorkoutQuestionDto>>
{
    private readonly ISender _sender;
    private readonly IPracticeQuestionGenerator _aiService;
    private readonly IApplicationDbContext _context;

    public GenerateAiSkillWorkoutCommandHandler(
        ISender sender,
        IPracticeQuestionGenerator aiService,
        IApplicationDbContext context)
    {
        _sender = sender;
        _aiService = aiService;
        _context = context;
    }

    public async Task<IReadOnlyList<AiWorkoutQuestionDto>> Handle(
        GenerateAiSkillWorkoutCommand request,
        CancellationToken cancellationToken)
    {
        var context = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        // The student's own choice below wins. Without one, the weakest skill a text quiz can exercise (see PracticeSkills).
        var targetSkill = PracticeSkills.DefaultTarget(context);

        if (request.SkillAreaId.HasValue && request.SkillAreaId.Value > 0)
        {
            var skill = await _context.SkillAreas
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == (int)request.SkillAreaId.Value, cancellationToken);

            if (skill is not null && !string.IsNullOrWhiteSpace(skill.Name))
            {
                targetSkill = skill.Name;
            }
        }

        return await _aiService.GenerateSkillWorkoutAsync(context, targetSkill, cancellationToken);
    }
}