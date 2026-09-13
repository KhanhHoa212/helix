using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.RemoveMentor;

public class RemoveMentorFromClassCommandHandler : IRequestHandler<RemoveMentorFromClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;

    public RemoveMentorFromClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDto> Handle(RemoveMentorFromClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .Include(c => c.Course)
                .ThenInclude(co => co.Program)
            .Include(c => c.Enrollments)
            .Include(c => c.Sessions)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (targetClass.Status == ClassStatus.Archived)
        {
            throw new ConflictException("Không thể gỡ Mentor khỏi lớp học đã được lưu trữ (Archived).");
        }

        targetClass.MentorId = null;
        await _context.SaveChangesAsync(cancellationToken);

        var activeCount = targetClass.Enrollments.Count(e => e.Status == EnrollmentStatus.Active);

        return new ClassDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.Course.Name,
            targetClass.Course.ProgramId,
            targetClass.Course.Program.Name,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            null,
            null,
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeCount,
            targetClass.Sessions.Count,
            targetClass.CreatedAt,
            targetClass.UpdatedAt
        );
    }
}
