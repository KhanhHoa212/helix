using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Commands.UpdateProgram;

public class UpdateProgramCommandHandler : IRequestHandler<UpdateProgramCommand, ProgramDto>
{
    private readonly IApplicationDbContext _context;

    public UpdateProgramCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ProgramDto> Handle(UpdateProgramCommand request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .Include(p => p.Coordinator)
            .Include(p => p.Courses)
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        program.Name = request.Name.Trim();
        program.Description = request.Description?.Trim();
        program.Status = request.Status;
        program.StartDate = request.StartDate;
        program.EndDate = request.EndDate;
        program.HopeSchoolLink = request.HopeSchoolLink?.Trim();

        if (request.CoordinatorId.HasValue)
        {
            var coordExists = await _context.Users
                .AnyAsync(u => u.Id == request.CoordinatorId.Value, cancellationToken);
            if (coordExists)
            {
                program.CoordinatorId = request.CoordinatorId.Value;
            }
        }

        await _context.SaveChangesAsync(cancellationToken);

        return new ProgramDto(
            program.Id,
            program.Name,
            program.Description,
            program.Status,
            program.StartDate,
            program.EndDate,
            program.CoordinatorId,
            program.Coordinator?.FullName,
            program.HopeSchoolLink,
            program.Courses.Count,
            program.CreatedAt,
            program.UpdatedAt
        );
    }
}
