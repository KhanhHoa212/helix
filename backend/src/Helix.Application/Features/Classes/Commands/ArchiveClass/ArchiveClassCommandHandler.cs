using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.ArchiveClass;

public class ArchiveClassCommandHandler : IRequestHandler<ArchiveClassCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public ArchiveClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(ArchiveClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        if (targetClass.Status == ClassStatus.Archived)
        {
            return true;
        }

        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(
                e => e.ClassId == request.Id && e.Status == EnrollmentStatus.Active,
                cancellationToken);

        if (hasActiveStudents)
        {
            throw new ConflictException(
                "Không thể lưu trữ lớp học vì đang có học viên theo học. Vui lòng chuyển hoặc kết thúc các enrollment đang hoạt động trước.");
        }

        targetClass.Status = ClassStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
