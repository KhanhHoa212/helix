using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.DeleteCourse;

public class DeleteCourseCommandHandler : IRequestHandler<DeleteCourseCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public DeleteCourseCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(DeleteCourseCommand request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        var hasClasses = await _context.Classes
            .AnyAsync(c => c.CourseId == request.Id, cancellationToken);

        if (hasClasses)
        {
            throw new ConflictException(
                "Không thể xóa vĩnh viễn khóa học đã có lớp học. Hãy xóa các lớp chưa sử dụng hoặc lưu trữ khóa học thay vì xóa.");
        }

        _context.Courses.Remove(course);
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
