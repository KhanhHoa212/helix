using Helix.Application.Features.Classes.Common;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.CreateCourse;

public class CreateCourseCommandHandler : IRequestHandler<CreateCourseCommand, CourseDto>
{
    private readonly IApplicationDbContext _context;

    public CreateCourseCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<CourseDto> Handle(CreateCourseCommand request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == request.ProgramId, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.ProgramId);
        }

        if (program.Status == ProgramStatus.Archived)
        {
            throw new ConflictException("Không thể tạo khóa học cho chương trình đã lưu trữ (Archived).");
        }

        AcademicDeliveryPolicy.RequireOpenProgram(program.Status);

        var course = new Course
        {
            ProgramId = request.ProgramId,
            Name = request.Name.Trim(),
            Level = request.Level,
            Goal = request.Goal?.Trim(),
            Description = request.Description?.Trim(),
            Status = CourseStatus.Active
        };

        _context.Courses.Add(course);
        await _context.SaveChangesAsync(cancellationToken);

        return new CourseDto(
            course.Id,
            course.ProgramId,
            program.Name,
            course.Name,
            course.Level,
            course.Goal,
            course.Description,
            course.Status,
            0,
            course.CreatedAt,
            course.UpdatedAt,
            ProgramStatus: program.Status
        );
    }
}
