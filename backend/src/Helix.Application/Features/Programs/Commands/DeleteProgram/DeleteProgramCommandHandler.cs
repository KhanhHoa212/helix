using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Commands.DeleteProgram;

public class DeleteProgramCommandHandler : IRequestHandler<DeleteProgramCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public DeleteProgramCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(
        DeleteProgramCommand request,
        CancellationToken cancellationToken)
    {
        await _context.ExecuteProgramConfigurationAsync(request.Id, token => DeleteLockedAsync(request, token), cancellationToken);
        return true;
    }

    private async Task DeleteLockedAsync(DeleteProgramCommand request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        if (!await AcademicDeletionPolicy.DeletablePrograms(_context).AnyAsync(p => p.Id == request.Id, cancellationToken))
        {
            throw new ConflictException(
                "A program with courses, assessments or question banks cannot be permanently deleted. Archive the program instead.");
        }

        _context.Programs.Remove(program);
        await _context.SaveChangesAsync(cancellationToken);
    }
}
