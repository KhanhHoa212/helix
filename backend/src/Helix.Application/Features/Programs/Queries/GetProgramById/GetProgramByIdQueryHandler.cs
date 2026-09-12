using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Queries.GetProgramById;

public class GetProgramByIdQueryHandler : IRequestHandler<GetProgramByIdQuery, ProgramDetailDto>
{
    private readonly IApplicationDbContext _context;

    public GetProgramByIdQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ProgramDetailDto> Handle(GetProgramByIdQuery request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .AsNoTracking()
            .Include(p => p.Coordinator)
            .Include(p => p.Courses)
                .ThenInclude(c => c.Classes)
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        var courses = program.Courses
            .Select(c => new CourseSummaryDto(
                c.Id,
                c.Name,
                c.Level,
                c.Status,
                c.Goal,
                c.Classes.Count
            ))
            .ToList();

        return new ProgramDetailDto(
            program.Id,
            program.Name,
            program.Description,
            program.Status,
            program.StartDate,
            program.EndDate,
            program.CoordinatorId,
            program.Coordinator?.FullName,
            program.HopeSchoolLink,
            program.CreatedAt,
            program.UpdatedAt,
            courses
        );
    }
}
