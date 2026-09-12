using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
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

    public async Task<bool> Handle(DeleteProgramCommand request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        // 1. Chặn xóa nếu có học sinh đang theo học trong bất kỳ lớp nào thuộc chương trình
        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(e => e.Class.Course.ProgramId == request.Id && e.Status == EnrollmentStatus.Active, cancellationToken);

        if (hasActiveStudents)
        {
            throw new ConflictException("Không thể lưu trữ (xóa) chương trình vì đang có học viên đang theo học trong các lớp thuộc chương trình này.");
        }

        // 2. Chặn xóa nếu có lớp học đang diễn ra (InProgress) hoặc sắp mở (Upcoming)
        var hasActiveClasses = await _context.Classes
            .AnyAsync(c => c.Course.ProgramId == request.Id && 
                          (c.Status == ClassStatus.InProgress || c.Status == ClassStatus.Upcoming), cancellationToken);

        if (hasActiveClasses)
        {
            throw new ConflictException("Không thể lưu trữ (xóa) chương trình vì vẫn còn lớp học đang mở hoặc đang trong quá trình giảng dạy.");
        }

        // 3. Chặn xóa nếu vẫn còn khóa học đang hoạt động (Active)
        var hasActiveCourses = await _context.Courses
            .AnyAsync(c => c.ProgramId == request.Id && c.Status == CourseStatus.Active, cancellationToken);

        if (hasActiveCourses)
        {
            throw new ConflictException("Không thể lưu trữ (xóa) chương trình vì vẫn còn khóa học trực thuộc đang hoạt động (Active). Vui lòng lưu trữ các khóa học con trước.");
        }

        // Soft delete according to BR-42 & Clean Architecture principles
        program.Status = ProgramStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
