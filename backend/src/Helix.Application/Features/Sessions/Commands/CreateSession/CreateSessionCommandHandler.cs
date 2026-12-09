using Helix.Application.Features.Classes.Common;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Sessions.Commands.CreateSession;

public class CreateSessionCommandHandler : IRequestHandler<CreateSessionCommand, SessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope? _auditScope;
    private readonly ILogger<CreateSessionCommandHandler>? _logger;

    public CreateSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAuditScope? auditScope = null,
        ILogger<CreateSessionCommandHandler>? logger = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
        _logger = logger;
    }

    public async Task<SessionDto> Handle(
        CreateSessionCommand request,
        CancellationToken cancellationToken)
    {
        SessionDto result = null!;
        await _context.ExecuteClassScheduleAsync(request.ClassId, async token =>
            result = await CreateLockedAsync(request, token), cancellationToken);
        return result;
    }

    private async Task<SessionDto> CreateLockedAsync(CreateSessionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var targetClass = await _context.Classes
            .AsNoTracking()
            .Where(classEntity => classEntity.Id == request.ClassId)
            .Select(classEntity => new
            {
                classEntity.Id,
                classEntity.Name,
                classEntity.StartDate,
                classEntity.EndDate,
                classEntity.Status,
                CourseStatus = classEntity.Course.Status,
                ProgramStatus = classEntity.Course.Program.Status
                , ProgramStartDate = classEntity.Course.Program.StartDate
                , ProgramEndDate = classEntity.Course.Program.EndDate
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (targetClass is null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        SessionAccess.RequireScheduleManager(actor);
        await Timetable.TimetableSlotPolicy.RequireAsync(_context,
            [(request.StartTime, request.EndTime)], cancellationToken);

        AcademicDeliveryPolicy.RequireFutureSession(request.SessionDate, request.StartTime, _clock.UtcNow);

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.CourseStatus, targetClass.ProgramStatus);

        var mentor = await _context.Users
            .AsNoTracking()
            .Where(user =>
                user.Id == request.MentorId
                && user.Role == UserRole.Mentor
                && user.Status == UserStatus.Active)
            .Select(user => new { user.Id, user.FullName })
            .SingleOrDefaultAsync(cancellationToken);

        if (mentor is null)
        {
            throw new ConflictException("The selected mentor does not exist or is not active.");
        }

        if (targetClass.Status is ClassStatus.Completed or ClassStatus.Archived)
        {
            throw new ConflictException("Sessions cannot be scheduled for a completed or archived class.");
        }

        if (!AcademicPeriodPolicy.IsWithinProgram(targetClass.StartDate, targetClass.EndDate,
                targetClass.ProgramStartDate, targetClass.ProgramEndDate))
            throw new ConflictException("Set valid class dates within the program period before adding sessions.");

        if (targetClass.StartDate.HasValue && request.SessionDate < targetClass.StartDate.Value
            || targetClass.EndDate.HasValue && request.SessionDate > targetClass.EndDate.Value)
        {
            throw new ConflictException("Session date must be within the class date range.");
        }

        await SessionAccess.EnsureNoOverlapAsync(
            _context,
            request.ClassId,
            request.MentorId,
            request.SessionDate,
            request.StartTime,
            request.EndTime,
            null,
            cancellationToken);

        var session = new Session
        {
            ClassId = request.ClassId,
            MentorId = request.MentorId,
            SessionDate = request.SessionDate,
            StartTime = request.StartTime,
            EndTime = request.EndTime,
            Status = SessionStatus.Upcoming,
            MeetingLink = string.IsNullOrWhiteSpace(request.MeetingLink) ? null : request.MeetingLink.Trim(),
            Notes = request.Notes
        };

        _context.Sessions.Add(session);
        await _context.SaveChangesAsync(cancellationToken);

        if (_auditScope?.Current is not null)
        {
            _auditScope.Enrich(session.Id.ToString(), null);
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Audit enrichment failed for created session {SessionId}.", session.Id);
            }
        }

        return new SessionDto(
            session.Id,
            session.ClassId,
            targetClass.Name,
            mentor.Id,
            mentor.FullName,
            session.SessionDate,
            session.StartTime,
            session.EndTime,
            session.Status,
            session.MeetingLink,
            session.RecordingLink,
            session.Notes,
            session.CreatedAt,
            session.UpdatedAt,
            HasMeetingLink: session.Status != SessionStatus.Cancelled && !string.IsNullOrWhiteSpace(session.MeetingLink));
    }
}
