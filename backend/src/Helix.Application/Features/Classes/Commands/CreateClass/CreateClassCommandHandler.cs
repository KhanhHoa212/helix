using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Classes.Commands.CreateClass;

public class CreateClassCommandHandler : IRequestHandler<CreateClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IAppNotificationPublisher? _publisher;
    private readonly IAuditScope? _auditScope;
    private readonly ILogger<CreateClassCommandHandler>? _logger;

    public CreateClassCommandHandler(
        IApplicationDbContext context,
        IAppNotificationPublisher? publisher = null,
        IAuditScope? auditScope = null,
        ILogger<CreateClassCommandHandler>? logger = null)
    {
        _context = context;
        _publisher = publisher;
        _auditScope = auditScope;
        _logger = logger;
    }

    public CreateClassCommandHandler(
        IApplicationDbContext context,
        IAuditScope? auditScope,
        ILogger<CreateClassCommandHandler>? logger = null)
        : this(context, null, auditScope, logger)
    {
    }

    public async Task<ClassDto> Handle(CreateClassCommand request, CancellationToken cancellationToken)
    {
        var programId = await _context.Courses.AsNoTracking().Where(c => c.Id == request.CourseId)
            .Select(c => (long?)c.ProgramId).SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Course), request.CourseId);
        ClassDto result = null!;
        await _context.ExecuteProgramConfigurationAsync(programId, async token =>
            result = await CreateLockedAsync(request, token), cancellationToken);
        return result;
    }

    private async Task<ClassDto> CreateLockedAsync(CreateClassCommand request, CancellationToken cancellationToken)
    {
        var slots = request.ScheduleSlots?
            .Select(s => new ClassScheduleSlot(s.DayOfWeek, s.StartTime, s.EndTime))
            .ToList();
        var created = await ClassCreationCore.CreateAsync(_context, _publisher, new NewClassInput(
            request.CourseId, request.Name, request.Capacity, request.StartDate, request.EndDate,
            request.SchedulePattern, request.MentorId, slots), cancellationToken);
        var newClass = created.Entity;
        var course = created.Course;

        if (request.MentorId.HasValue && _publisher is not null)
        {
            // The core only queued the notification: save it, then dispatch.
            await _context.SaveChangesAsync(cancellationToken);
            await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }

        if (_auditScope?.Current is not null)
        {
            _auditScope.Enrich(newClass.Id.ToString(), null);
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Audit enrichment failed for created class {ClassId}.", newClass.Id);
            }
        }

        return new ClassDto(
            newClass.Id,
            newClass.CourseId,
            course.Name,
            course.ProgramId,
            course.Program.Name,
            newClass.Name,
            newClass.Capacity,
            newClass.Status,
            newClass.MentorId,
            created.Mentor?.FullName,
            newClass.StartDate,
            newClass.EndDate,
            newClass.SchedulePattern,
            0,
            0,
            newClass.CreatedAt,
            newClass.UpdatedAt,
            newClass.ScheduleSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
        );
    }
}
