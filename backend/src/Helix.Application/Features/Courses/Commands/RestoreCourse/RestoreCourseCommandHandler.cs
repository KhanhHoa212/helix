using Helix.Application.Features.Classes.Common;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.RestoreCourse;

public class RestoreCourseCommandHandler : IRequestHandler<RestoreCourseCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public RestoreCourseCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(RestoreCourseCommand request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .Include(c => c.Program)
            .Include(c => c.Classes).ThenInclude(c => c.Sessions)
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        if (course.Status == CourseStatus.Active)
        {
            return true;
        }

        if (course.Program.Status == ProgramStatus.Archived)
        {
            throw new ConflictException(
                "Không thể khôi phục khóa học khi chương trình cha đang được lưu trữ. Vui lòng khôi phục chương trình trước.");
        }

        AcademicDeliveryPolicy.RequireOpenProgram(course.Program.Status);

        var candidates = course.Classes.Select(c =>
            MentorScheduleConflictChecker.ReservationCandidate(c, CourseStatus.Active, course.Program.Status));
        await MentorScheduleConflictChecker.EnsureReservationsAsync(_context, candidates, cancellationToken);

        course.Status = CourseStatus.Active;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
