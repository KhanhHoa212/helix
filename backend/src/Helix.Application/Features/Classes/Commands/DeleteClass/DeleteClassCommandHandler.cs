using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.DeleteClass;

public class DeleteClassCommandHandler : IRequestHandler<DeleteClassCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public DeleteClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(DeleteClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        // Chặn xóa nếu có học sinh đang theo học trong lớp này
        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(e => e.ClassId == request.Id && e.Status == EnrollmentStatus.Active, cancellationToken);

        if (hasActiveStudents)
        {
            throw new ConflictException("Không thể lưu trữ (xóa) lớp học vì đang có học viên đang theo học trong lớp này.");
        }

        targetClass.Status = ClassStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
