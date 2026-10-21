using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Commands.UpdateProgram;

public class UpdateProgramCommandHandler : IRequestHandler<UpdateProgramCommand, ProgramDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public UpdateProgramCommandHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
    }

    public async Task<ProgramDto> Handle(UpdateProgramCommand request, CancellationToken cancellationToken)
    {
        ProgramDto result = null!;
        await _context.ExecuteProgramConfigurationAsync(request.Id, async token =>
            result = await UpdateLockedAsync(request, token), cancellationToken);
        return result;
    }

    private async Task<ProgramDto> UpdateLockedAsync(UpdateProgramCommand request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .Include(p => p.Coordinator)
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        if (program.Status == ProgramStatus.Archived)
        {
            throw new ConflictException(
                "An archived program must be restored before it can be edited.");
        }

        var childClasses = _context.Programs.Where(p => p.Id == request.Id)
            .SelectMany(p => p.Courses).SelectMany(c => c.Classes);
        var periodChanged = request.StartDate != program.StartDate || request.EndDate != program.EndDate;
        if (program.Status == ProgramStatus.Completed &&
            (periodChanged || request.Status != ProgramStatus.Completed))
            throw new ConflictException("A completed program's delivery configuration is locked. Duplicate its structure for a new delivery.");
        if (periodChanged || request.Status == ProgramStatus.Active && program.Status != ProgramStatus.Active)
        {
            AcademicPeriodPolicy.RequirePeriod(request.StartDate, request.EndDate);
            // Legacy partial periods may be completed later; never exclude any known date or teaching history.
            var outside = await childClasses.Where(c =>
                c.StartDate.HasValue && (c.StartDate < request.StartDate || c.StartDate > request.EndDate)
                || c.EndDate.HasValue && (c.EndDate < request.StartDate || c.EndDate > request.EndDate)
                || c.Sessions.Any(s => s.Status != SessionStatus.Cancelled
                    && (s.SessionDate < request.StartDate || s.SessionDate > request.EndDate)))
                .OrderBy(c => c.Id).Select(c => new { c.Name }).FirstOrDefaultAsync(cancellationToken);
            if (outside is not null)
                throw new ConflictException($"Program dates would exclude class '{outside.Name}'. Adjust that class first; no class dates were changed.");
        }

        if (request.Status == ProgramStatus.Completed && program.Status != ProgramStatus.Completed)
        {
            var (today, time) = AcademicDeliveryPolicy.LocalTime(_clock.UtcNow);
            if (await childClasses.AnyAsync(c => c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress
                || c.Sessions.Any(s => s.Status != SessionStatus.Cancelled
                    && (s.SessionDate > today || (s.SessionDate == today && s.EndTime > time))), cancellationToken))
                throw new ConflictException("This program cannot be completed while it has operational classes or ongoing/future sessions. Resolve these activities first; no child records will be changed automatically.");
        }

        if (request.Status == ProgramStatus.Active && program.Status != ProgramStatus.Active)
        {
            var classes = await childClasses.Include(c => c.Course).ThenInclude(c => c.Program)
                .Include(c => c.Sessions).ToListAsync(cancellationToken);
            var candidates = classes.Select(c =>
                MentorScheduleConflictChecker.ReservationCandidate(c, c.Course.Status, ProgramStatus.Active));
            await MentorScheduleConflictChecker.EnsureReservationsAsync(_context, candidates, cancellationToken);
        }

        if (request.CoordinatorId.HasValue)
        {
            var coordinator = await _context.Users
                .SingleOrDefaultAsync(u => u.Id == request.CoordinatorId.Value
                    && u.Role == UserRole.Coordinator && u.Status == UserStatus.Active, cancellationToken)
                ?? throw new ConflictException("Select an active Coordinator account.");
            program.CoordinatorId = coordinator.Id;
            program.Coordinator = coordinator;
        }

        program.Name = request.Name.Trim();
        program.Description = request.Description?.Trim();
        program.Status = request.Status;
        program.StartDate = request.StartDate;
        program.EndDate = request.EndDate;
        program.HopeSchoolLink = request.HopeSchoolLink?.Trim();

        await _context.SaveChangesAsync(cancellationToken);

        return await _context.Programs.Where(p => p.Id == request.Id).Select(p => new ProgramDto(
            p.Id, p.Name, p.Description, p.Status, p.StartDate, p.EndDate,
            p.CoordinatorId, p.Coordinator != null ? p.Coordinator.FullName : null, p.HopeSchoolLink,
            p.Courses.Count, p.Courses.SelectMany(c => c.Classes).Count(),
            p.Courses.SelectMany(c => c.Classes).Sum(c => (int)c.Capacity),
            p.Courses.SelectMany(c => c.Classes).Sum(c => c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)),
            p.Courses.SelectMany(c => c.Classes).Sum(c => c.Sessions.Count(s => s.Status == SessionStatus.Upcoming)),
            p.Courses.SelectMany(c => c.Classes).Count(c => c.MentorId == null),
            p.Courses.SelectMany(c => c.Classes).Count(c => c.SchedulePattern == null),
            p.CreatedAt, p.UpdatedAt, AcademicTimeProgress.NotScheduled)).SingleAsync(cancellationToken)
            with { TimeProgress = AcademicPeriodPolicy.Progress(program.StartDate, program.EndDate, _clock.UtcNow) };
    }
}
