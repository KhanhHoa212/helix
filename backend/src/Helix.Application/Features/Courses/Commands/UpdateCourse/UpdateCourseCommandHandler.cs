using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.UpdateCourse;

public class UpdateCourseCommandHandler : IRequestHandler<UpdateCourseCommand, CourseDto>
{
    private readonly IApplicationDbContext _context;

    public UpdateCourseCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<CourseDto> Handle(UpdateCourseCommand request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .Include(c => c.Program)
            .Include(c => c.Classes)
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        course.Name = request.Name.Trim();
        course.Level = request.Level;
        course.Goal = request.Goal?.Trim();
        course.Description = request.Description?.Trim();

        await _context.SaveChangesAsync(cancellationToken);

        return new CourseDto(
            course.Id,
            course.ProgramId,
            course.Program.Name,
            course.Name,
            course.Level,
            course.Goal,
            course.Description,
            course.Status,
            course.Classes.Count,
            course.CreatedAt,
            course.UpdatedAt,
            ProgramStatus: course.Program.Status
        );
    }
}
