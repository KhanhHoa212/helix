using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Commands.ArchiveProgram;

public class ArchiveProgramCommandHandler : IRequestHandler<ArchiveProgramCommand, bool>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public ArchiveProgramCommandHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
    }

    public async Task<bool> Handle(
        ArchiveProgramCommand request,
        CancellationToken cancellationToken)
    {
        await _context.ExecuteProgramConfigurationAsync(request.Id, token => ArchiveLockedAsync(request, token), cancellationToken);
        return true;
    }

    private async Task ArchiveLockedAsync(ArchiveProgramCommand request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        if (program.Status == ProgramStatus.Archived)
        {
            return;
        }

        var (today, time) = AcademicDeliveryPolicy.LocalTime(_clock.UtcNow);
        var openSessionCount = await _context.Sessions.AsNoTracking().CountAsync(s =>
            s.Class.Course.ProgramId == request.Id && s.Status != SessionStatus.Cancelled
            && (s.SessionDate > today || (s.SessionDate == today && s.EndTime > time)), cancellationToken);
        if (openSessionCount > 0)
            throw new ConflictException($"Cannot archive this program: {openSessionCount} ongoing or future session(s) remain. Open Sessions and reschedule or cancel them first. No sessions were cancelled.");

        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(
                e => e.Class.Course.ProgramId == request.Id
                    && e.Status == EnrollmentStatus.Active
                    && (e.Class.Status == ClassStatus.Upcoming || e.Class.Status == ClassStatus.InProgress),
                cancellationToken);

        if (hasActiveStudents)
        {
            throw new ConflictException(
                "The program cannot be archived while students have active enrollments in its classes.");
        }

        var hasOperationalClasses = await _context.Classes
            .AnyAsync(
                c => c.Course.ProgramId == request.Id
                    && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress),
                cancellationToken);

        if (hasOperationalClasses)
        {
            throw new ConflictException(
                "The program cannot be archived while it contains Upcoming or In Progress classes. Archive or complete those classes first.");
        }

        var hasActiveCourses = await _context.Courses
            .AnyAsync(
                c => c.ProgramId == request.Id && c.Status == CourseStatus.Active,
                cancellationToken);

        if (hasActiveCourses)
        {
            throw new ConflictException(
                "The program cannot be archived while it contains active courses. Archive those courses first.");
        }

        program.Status = ProgramStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);
    }
}
