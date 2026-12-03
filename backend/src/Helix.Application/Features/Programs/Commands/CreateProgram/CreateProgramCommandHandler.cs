using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Programs.Common;
using Helix.Application.Features.Programs.DTOs;
using MediatR;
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
        long? actorUserId = long.TryParse(_currentUserService.UserId, out var parsedUserId) ? parsedUserId : null;

        // The validator guarantees both dates are present on the real path; unit tests may bypass it.
        var created = await ProgramCreationCore.CreateAsync(_context, actorUserId,
            new NewProgramInput(request.Name, request.Description, request.StartDate, request.EndDate, request.HopeSchoolLink),
            cancellationToken);
        var program = created.Entity;
        var coordinatorName = created.CoordinatorName;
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
