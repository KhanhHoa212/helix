using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.ArchiveClass;

public class ArchiveClassCommandHandler : IRequestHandler<ArchiveClassCommand, bool>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public ArchiveClassCommandHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
    }

    public async Task<bool> Handle(ArchiveClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        if (targetClass.Status == ClassStatus.Archived)
        {
            return true;
        }

        var (today, time) = AcademicDeliveryPolicy.LocalTime(_clock.UtcNow);
        var openSessionCount = await _context.Sessions.AsNoTracking().CountAsync(s =>
            s.ClassId == request.Id && s.Status != SessionStatus.Cancelled
            && (s.SessionDate > today || (s.SessionDate == today && s.EndTime > time)), cancellationToken);
        if (openSessionCount > 0)
            throw new ConflictException($"Cannot archive this class: {openSessionCount} ongoing or future session(s) remain. Open Sessions and reschedule or cancel them first. No sessions were cancelled.");

        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(
                e => e.ClassId == request.Id && e.Status == EnrollmentStatus.Active,
                cancellationToken);

        if (hasActiveStudents && targetClass.Status != ClassStatus.Completed)
        {
            throw new ConflictException(
                "Không thể lưu trữ lớp học vì đang có học viên theo học. Vui lòng chuyển hoặc kết thúc các enrollment đang hoạt động trước.");
        }

        targetClass.Status = ClassStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
