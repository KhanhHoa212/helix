using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetAssessments;

public class GetAssessmentsQueryHandler : IRequestHandler<GetAssessmentsQuery, PagedResponse<AssessmentDto>>
{
    private readonly IApplicationDbContext _context;

    public GetAssessmentsQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PagedResponse<AssessmentDto>> Handle(GetAssessmentsQuery request, CancellationToken cancellationToken)
    {
        var page = Math.Max(1, request.PageNumber);
        var size = Math.Clamp(request.PageSize, 1, 100);

        var query = _context.Assessments.AsNoTracking().AsQueryable();
        if(await _context.HasCatalogAuthoringSchemaAsync(cancellationToken))
            query=query.Where(a=>!_context.AssessmentDeliveryConfigs.Any(c=>c.AssessmentId==a.Id));
        if (request.Purpose.HasValue)
        {
            query = query.Where(a => a.Purpose == request.Purpose.Value);
        }

        if (request.Status.HasValue)
        {
            query = query.Where(a => a.Status == request.Status.Value);
        }

        if (request.ProgramId.HasValue)
        {
            query = query.Where(a => a.ProgramId == request.ProgramId.Value);
        }

        var total = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(a => a.CreatedAt)
            .Skip((page - 1) * size)
            .Take(size)
            .Select(a => new AssessmentDto(
                a.Id, a.Title, a.Purpose, a.Status, a.BankId, a.ClassId,
                a.TimeLimitMinutes, a.MaxAttempts,
                a.AssessmentQuestions.Count,
                a.Purpose != AssessmentPurpose.Placement && a.IsStaged,
                a.CreatedAt, a.UpdatedAt,
                null, null,
                a.ProgramId,
                a.Program != null ? a.Program.Name : null))
            .ToListAsync(cancellationToken);

        return new PagedResponse<AssessmentDto> { Items = items, PageNumber = page, PageSize = size, TotalCount = total };
    }
}
