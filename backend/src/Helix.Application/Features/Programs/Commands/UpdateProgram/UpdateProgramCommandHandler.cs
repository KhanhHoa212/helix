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
        var program = await _context.Programs
            .Include(p => p.Coordinator)
            .Include(p => p.Courses)
                .ThenInclude(c => c.Classes)
                    .ThenInclude(c => c.Enrollments)
            .Include(p => p.Courses)
                .ThenInclude(c => c.Classes)
                    .ThenInclude(c => c.Sessions)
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

        if (request.Status == ProgramStatus.Completed && program.Status != ProgramStatus.Completed)
        {
            var (today, time) = AcademicDeliveryPolicy.LocalTime(_clock.UtcNow);
            var childClasses = program.Courses.SelectMany(c => c.Classes).ToList();
            if (childClasses.Any(c => c.Status is ClassStatus.Upcoming or ClassStatus.InProgress
                || c.Enrollments.Any(e => e.Status == EnrollmentStatus.Active)
                || c.Sessions.Any(s => s.Status != SessionStatus.Cancelled
                    && (s.SessionDate > today || (s.SessionDate == today && s.EndTime > time)))))
                throw new ConflictException("This program cannot be completed while it has operational classes, active enrollments, or ongoing/future sessions. Resolve these activities first; no child records will be changed automatically.");
        }

        if (request.Status == ProgramStatus.Active && program.Status != ProgramStatus.Active)
        {
            var candidates = program.Courses.SelectMany(course => course.Classes.Select(c =>
                MentorScheduleConflictChecker.ReservationCandidate(c, course.Status, ProgramStatus.Active)));
            await MentorScheduleConflictChecker.EnsureReservationsAsync(_context, candidates, cancellationToken);
        }

        program.Name = request.Name.Trim();
        program.Description = request.Description?.Trim();
        program.Status = request.Status;
        program.StartDate = request.StartDate;
        program.EndDate = request.EndDate;
        program.HopeSchoolLink = request.HopeSchoolLink?.Trim();

        if (request.CoordinatorId.HasValue)
        {
            var coordExists = await _context.Users
                .AnyAsync(u => u.Id == request.CoordinatorId.Value, cancellationToken);
            if (coordExists)
            {
                program.CoordinatorId = request.CoordinatorId.Value;
            }
        }

        await _context.SaveChangesAsync(cancellationToken);

        var classes = program.Courses.SelectMany(course => course.Classes).ToList();

        return new ProgramDto(
            program.Id,
            program.Name,
            program.Description,
            program.Status,
            program.StartDate,
            program.EndDate,
            program.CoordinatorId,
            program.Coordinator?.FullName,
            program.HopeSchoolLink,
            program.Courses.Count,
            classes.Count,
            classes.Sum(c => (int)c.Capacity),
            classes.Sum(c => c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)),
            classes.Sum(c => c.Sessions.Count(s => s.Status == SessionStatus.Upcoming)),
            classes.Count(c => c.MentorId == null),
            classes.Count(c => c.SchedulePattern == null),
            program.CreatedAt,
            program.UpdatedAt
        );
    }
}
