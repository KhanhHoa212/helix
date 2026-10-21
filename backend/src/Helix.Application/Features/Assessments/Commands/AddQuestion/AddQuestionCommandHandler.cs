using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.AddQuestion;

public class AddQuestionCommandHandler : IRequestHandler<AddQuestionCommand, long>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public AddQuestionCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<long> Handle(AddQuestionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var assessment = await _context.Assessments
            .AsNoTracking()
            .Where(a => a.Id == request.AssessmentId)
            .Select(a => new { a.Id, a.Purpose, a.Status, a.BankId, a.ClassId })
            .SingleOrDefaultAsync(cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
        }

        if (assessment.Status != AssessmentStatus.Draft)
        {
            throw new ConflictException("Questions can only be added to draft assessments.");
        }

        // Placement bank isolation: PlacementOnly; ClassTest: ClassOnly/Public; Practice: Private/Public.
        if (assessment.Purpose == AssessmentPurpose.Placement)
        {
            AssessmentAccess.RequireCoordinator(actor);
            if (request.Visibility != QuestionVisibility.PlacementOnly)
            {
                throw new ValidationException("Visibility", "Placement questions must use PlacementOnly visibility.");
            }
        }
        else if (assessment.Purpose == AssessmentPurpose.ClassTest)
        {
            var mentorId = await _context.Classes.AsNoTracking()
                .Where(c => c.Id == assessment.ClassId)
                .Select(c => (long?)c.MentorId)
                .SingleOrDefaultAsync(cancellationToken);
            AssessmentAccess.RequireMentorOfClass(actor, mentorId);
            if (request.Visibility is not (QuestionVisibility.ClassOnly or QuestionVisibility.Public))
            {
                throw new ValidationException("Visibility", "Class test questions must be ClassOnly or Public.");
            }
        }

        var skillExists = await _context.SkillAreas.AsNoTracking()
            .AnyAsync(s => s.Id == request.SkillAreaId, cancellationToken);
        if (!skillExists)
        {
            throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        }

        var question = new Question
        {
            BankId = assessment.BankId,
            SkillAreaId = request.SkillAreaId,
            Level = request.Level,
            Type = request.Type,
            Content = request.Content.Trim(),
            Points = request.Points,
            Visibility = request.Visibility,
            AllowPracticeReuse = request.AllowPracticeReuse,
            AudioStorageKey = string.IsNullOrWhiteSpace(request.AudioStorageKey) ? null : request.AudioStorageKey.Trim(),
            AudioTranscript = string.IsNullOrWhiteSpace(request.AudioTranscript) ? null : request.AudioTranscript.Trim(),
            AllowedPlays = request.AllowedPlays,
            CreatedBy = actor.Id,
            IsActive = true,
            Options = request.Options
                .Select((o, i) => new QuestionOption { Content = o.Content.Trim(), IsCorrect = o.IsCorrect, Order = i })
                .ToList()
        };

        // Placement always uses one fixed question set. Other assessment types may use stages.
        var stage = assessment.Purpose == AssessmentPurpose.Placement
            ? AssessmentStaging.RoutingStage
            : request.Stage;

        var maxOrder = await _context.AssessmentQuestions.AsNoTracking()
            .Where(aq => aq.AssessmentId == request.AssessmentId && aq.Stage == stage)
            .Select(aq => (int?)aq.Order)
            .MaxAsync(cancellationToken) ?? -1;

        _context.AssessmentQuestions.Add(new AssessmentQuestion
        {
            AssessmentId = request.AssessmentId,
            Question = question,
            Order = maxOrder + 1,
            Stage = stage
        });
        // The link tracks its new question/options graph. A single EF transaction
        // prevents an unlinked bank question when the link insert fails.
        await _context.SaveChangesAsync(cancellationToken);

        return question.Id;
    }
}
