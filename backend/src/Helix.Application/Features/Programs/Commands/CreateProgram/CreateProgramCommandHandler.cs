using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Commands.CreateProgram;

public class CreateProgramCommandHandler : IRequestHandler<CreateProgramCommand, ProgramDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUserService;

    public CreateProgramCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUserService)
    {
        _context = context;
        _currentUserService = currentUserService;
    }

    public async Task<ProgramDto> Handle(CreateProgramCommand request, CancellationToken cancellationToken)
    {
        long? coordinatorId = null;
        string? coordinatorName = null;

        if (long.TryParse(_currentUserService.UserId, out var parsedUserId))
        {
            var user = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == parsedUserId, cancellationToken);

            if (user is { Role: UserRole.Coordinator, Status: UserStatus.Active })
            {
                coordinatorId = user.Id;
                coordinatorName = user.FullName;
            }
        }

        var program = new Domain.Entities.Program
        {
            Name = request.Name.Trim(),
            Description = request.Description?.Trim(),
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            HopeSchoolLink = request.HopeSchoolLink?.Trim(),
            CoordinatorId = coordinatorId,
            Status = ProgramStatus.Draft
        };

        _context.Programs.Add(program);
        await _context.SaveChangesAsync(cancellationToken);

        return new ProgramDto(
            program.Id,
            program.Name,
            program.Description,
            program.Status,
            program.StartDate,
            program.EndDate,
            program.CoordinatorId,
            coordinatorName,
            program.HopeSchoolLink,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            program.CreatedAt,
            program.UpdatedAt
        );
    }
}
