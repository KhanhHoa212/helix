using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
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
        var program = await _context.Programs
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        var hasCourses = await _context.Courses
            .AnyAsync(c => c.ProgramId == request.Id, cancellationToken);

        if (hasCourses)
        {
            throw new ConflictException(
                "A program that contains courses cannot be permanently deleted. Delete unused courses or archive the program instead.");
        }

        _context.Programs.Remove(program);
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
