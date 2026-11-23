using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetAssessmentDetail;

public class GetAssessmentDetailQueryHandler : IRequestHandler<GetAssessmentDetailQuery, AssessmentDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetAssessmentDetailQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AssessmentDetailDto> Handle(GetAssessmentDetailQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role is UserRole.Student or UserRole.HopeSchoolRepresentative)
        {
            throw new ForbiddenAccessException("Students may only access questions through their own attempt.");
        }

        var assessment = await _context.Assessments.AsNoTracking()
            .Where(a => a.Id == request.AssessmentId)
            .Select(a => new
            {
                a.Id, a.Title, a.Description, a.Purpose, a.Status, a.BankId, a.ClassId,
                a.ProgramId, ProgramName = a.Program != null ? a.Program.Name : null,
                a.TimeLimitMinutes, a.MaxAttempts, a.ElementaryThreshold, a.IntermediateThreshold,
                a.IsStaged, a.BranchThreshold, a.Deadline, a.UpdatedAt
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
        }

        if (actor.Role == UserRole.Mentor)
        {
            var ownsClass = assessment.ClassId.HasValue
                && await _context.Classes.AsNoTracking()
                    .AnyAsync(c => c.Id == assessment.ClassId.Value && c.MentorId == actor.Id, cancellationToken);

            if (!ownsClass)
            {
                throw new ForbiddenAccessException("You may only view assessments for your own class.");
            }
        }

        var questions = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == request.AssessmentId && q.IsActive
            orderby aq.Order
            select new { aq, q })
            .ToListAsync(cancellationToken);

        var optionLookup = await _context.QuestionOptions.AsNoTracking()
            .Where(o => questions.Select(x => x.q.Id).Contains(o.QuestionId))
            .OrderBy(o => o.Order)
            .ToListAsync(cancellationToken);

        var dtos = questions.Select(x => new AssessmentQuestionDto(
            x.q.Id, x.q.SkillAreaId, x.q.Level, x.q.Type, x.q.Content,
            x.aq.PointsOverride ?? x.q.Points, x.aq.Order, x.aq.Stage,
            x.q.AudioStorageKey != null, x.q.AudioTranscript, x.q.AllowedPlays,
            optionLookup.Where(o => o.QuestionId == x.q.Id)
                .Select(o => new AssessmentOptionDto(o.Id, o.Content, o.Order, o.IsCorrect))
                .ToList(), x.q.AudioStorageKey, x.q.UpdatedAt)).ToList();

        return new AssessmentDetailDto(
            assessment.Id, assessment.Title, assessment.Description, assessment.Purpose,
            assessment.Status, assessment.BankId, assessment.ClassId, assessment.TimeLimitMinutes,
            assessment.MaxAttempts, assessment.ElementaryThreshold, assessment.IntermediateThreshold,
            assessment.IsStaged, assessment.BranchThreshold,
            assessment.Deadline, assessment.UpdatedAt, dtos,
            assessment.ProgramId, assessment.ProgramName);
    }
}
