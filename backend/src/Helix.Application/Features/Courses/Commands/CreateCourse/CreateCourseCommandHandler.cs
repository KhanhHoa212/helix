using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Common;
using Helix.Application.Features.Courses.DTOs;
using MediatR;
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
        var created = await CourseCreationCore.CreateAsync(_context,
            new NewCourseInput(request.ProgramId, request.Name, request.Level, request.Goal, request.Description),
            cancellationToken);
        var course = created.Entity;
        var program = created.Program;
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
