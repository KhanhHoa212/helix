using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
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

        if (targetClass.Status is not (ClassStatus.Upcoming or ClassStatus.Archived))
        {
            throw new ConflictException(
                "Chỉ có thể xóa vĩnh viễn lớp học đang ở trạng thái Upcoming hoặc Archived và chưa từng được sử dụng.");
        }

        if (!await AcademicDeletionPolicy.DeletableClasses(_context).AnyAsync(c => c.Id == request.Id, cancellationToken))
        {
            throw new ConflictException(
                "Không thể xóa vĩnh viễn lớp học đã có dữ liệu vận hành hoặc lịch sử học tập. Hãy lưu trữ lớp học thay vì xóa.");
        }

        _context.Classes.Remove(targetClass);
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
