using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Assessments.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetAssessmentDetail;

public class GetAssessmentDetailQueryHandler : IRequestHandler<GetAssessmentDetailQuery, AssessmentDetailDto>
{
    private readonly IApplicationDbContext _context;

    public GetAssessmentDetailQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<AssessmentDetailDto> Handle(GetAssessmentDetailQuery request, CancellationToken cancellationToken)
    {
        var assessment = await _context.Assessments.AsNoTracking()
            .Where(a => a.Id == request.AssessmentId)
            .Select(a => new
            {
                a.Id, a.Title, a.Description, a.Purpose, a.Status, a.BankId, a.ClassId,
                a.TimeLimitMinutes, a.MaxAttempts, a.ElementaryThreshold, a.IntermediateThreshold, a.Deadline, a.UpdatedAt
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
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
            x.aq.PointsOverride ?? x.q.Points, x.aq.Order,
            optionLookup.Where(o => o.QuestionId == x.q.Id)
                .Select(o => new AssessmentOptionDto(o.Id, o.Content, o.Order))
                .ToList())).ToList();

        return new AssessmentDetailDto(
            assessment.Id, assessment.Title, assessment.Description, assessment.Purpose,
            assessment.Status, assessment.BankId, assessment.ClassId, assessment.TimeLimitMinutes,
            assessment.MaxAttempts, assessment.ElementaryThreshold, assessment.IntermediateThreshold,
            assessment.Deadline, assessment.UpdatedAt, dtos);
    }
}
