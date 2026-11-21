using Helix.Application.Features.Classes.Common;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Courses.Commands.CreateCourse;

public class CreateCourseCommandHandler : IRequestHandler<CreateCourseCommand, CourseDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IAuditScope? _auditScope;
    private readonly ILogger<CreateCourseCommandHandler>? _logger;

    public CreateCourseCommandHandler(
        IApplicationDbContext context,
        IAuditScope? auditScope = null,
        ILogger<CreateCourseCommandHandler>? logger = null)
    {
        _context = context;
        _auditScope = auditScope;
        _logger = logger;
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

        if (_auditScope?.Current is not null)
        {
            _auditScope.Enrich(course.Id.ToString(), null);
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Audit enrichment failed for created course {CourseId}.", course.Id);
            }
        }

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
