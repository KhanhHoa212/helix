using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Commands.RestoreProgram;

public class RestoreProgramCommandHandler : IRequestHandler<RestoreProgramCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public RestoreProgramCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(
        RestoreProgramCommand request,
        CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        if (program.Status != ProgramStatus.Archived)
        {
            return true;
        }

        program.Status = ProgramStatus.Draft;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
