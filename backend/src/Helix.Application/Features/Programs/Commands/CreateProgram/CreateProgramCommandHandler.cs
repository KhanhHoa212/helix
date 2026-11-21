using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Programs.Commands.CreateProgram;

public class CreateProgramCommandHandler : IRequestHandler<CreateProgramCommand, ProgramDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUserService;
    private readonly IAuditScope? _auditScope;
    private readonly ILogger<CreateProgramCommandHandler>? _logger;

    public CreateProgramCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUserService,
        IAuditScope? auditScope = null,
        ILogger<CreateProgramCommandHandler>? logger = null)
    {
        _context = context;
        _currentUserService = currentUserService;
        _auditScope = auditScope;
        _logger = logger;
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

        if (_auditScope?.Current is not null)
        {
            _auditScope.Enrich(program.Id.ToString(), null);
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Audit enrichment failed for created program {ProgramId}.", program.Id);
            }
        }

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
