using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.UpdateAssignmentDeadline;

public class UpdateAssignmentDeadlineCommandHandler : IRequestHandler<UpdateAssignmentDeadlineCommand, AssignmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IAuditScope? _auditScope;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public UpdateAssignmentDeadlineCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAuditScope? auditScope = null)
    {
        _context = context;
        _auditScope = auditScope;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<AssignmentDto> Handle(UpdateAssignmentDeadlineCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await _context.Assignments
            .Include(item => item.Class)
            .Include(item => item.SkillArea)
            .Include(item => item.Session)
            .Include(item => item.Exercise)
            .SingleOrDefaultAsync(item => item.Id == request.AssignmentId, cancellationToken);

        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, assignment.Class.MentorId);

        if (assignment.Status != AssignmentStatus.Published)
        {
            throw new ConflictException("Only a published assignment can have its deadline updated.");
        }

        if (assignment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assignment was changed by another request. Refresh and try again.");
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var newDeadlineUtc = request.NewDeadline.ToUniversalTime();

        if (newDeadlineUtc <= now)
        {
            throw new ConflictException("The new deadline must be in the future.");
        }

        _auditScope?.Enrich(assignment.ClassId.ToString(),
            $"Assignment #{assignment.Id} \"{assignment.Title}\": deadline {assignment.Deadline:yyyy-MM-dd HH:mm} -> {newDeadlineUtc:yyyy-MM-dd HH:mm} UTC");
        assignment.Deadline = newDeadlineUtc;

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The assignment was changed by another request. Refresh and try again.", exception);
        }

        return AssignmentMapping.ToDto(
            assignment,
            assignment.Class.Name,
            assignment.SkillArea.Name,
            now,
            assignment.Session?.Title);
    }
}
