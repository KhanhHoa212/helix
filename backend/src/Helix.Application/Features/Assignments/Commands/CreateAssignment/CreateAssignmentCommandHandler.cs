using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.CreateAssignment;

public class CreateAssignmentCommandHandler : IRequestHandler<CreateAssignmentCommand, AssignmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public CreateAssignmentCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<AssignmentDto> Handle(CreateAssignmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var classInfo = await _context.Classes
            .AsNoTracking()
            .Where(item => item.Id == request.ClassId)
            .Select(item => new { item.Name, item.MentorId, item.Status })
            .SingleOrDefaultAsync(cancellationToken);

        if (classInfo is null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, classInfo.MentorId);

        if (classInfo.Status is ClassStatus.Completed or ClassStatus.Archived)
        {
            throw new ConflictException("Assignments cannot be created for a completed or archived class.");
        }

        var skillArea = await _context.SkillAreas
            .AsNoTracking()
            .Where(item => item.Id == request.SkillAreaId)
            .Select(item => new { item.Name })
            .SingleOrDefaultAsync(cancellationToken);

        if (skillArea is null)
        {
            throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        }

        string? sessionTitle = null;
        if (request.SessionId.HasValue)
        {
            var session = await _context.Sessions
                .AsNoTracking()
                .Where(item => item.Id == request.SessionId.Value && item.ClassId == request.ClassId)
                .Select(item => new { item.Id, item.Title, item.Status })
                .SingleOrDefaultAsync(cancellationToken);

            if (session is null)
            {
                throw new NotFoundException(nameof(Session), request.SessionId.Value);
            }

            if (session.Status == SessionStatus.Cancelled) throw new ConflictException("Assignments cannot be linked to a cancelled session.");

            sessionTitle = session.Title;
        }

        var assignment = new Assignment
        {
            ClassId = request.ClassId,
            SessionId = request.SessionId,
            Title = request.Title.Trim(),
            Instructions = string.IsNullOrWhiteSpace(request.Instructions) ? null : request.Instructions.Trim(),
            SkillAreaId = request.SkillAreaId,
            Deadline = request.Deadline.ToUniversalTime(),
            MaxScore = request.MaxScore,
            Status = AssignmentStatus.Draft,
            AllowLateSubmission = request.AllowLateSubmission,
            LatePenaltyPercent = request.LatePenaltyPercent,
            AllowResubmission = request.AllowResubmission,
            MaxResubmissionCount = request.MaxResubmissionCount,
            MaxSubmissionFiles = request.MaxSubmissionFiles,
            ShowScoreImmediately = request.ShowScoreImmediately,
            ShowFeedbackImmediately = request.ShowFeedbackImmediately,
            CreatedBy = actor.Id
        };

        _context.Assignments.Add(assignment);
        await _context.SaveChangesAsync(cancellationToken);

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        return AssignmentMapping.ToDto(assignment, classInfo.Name, skillArea.Name, now, sessionTitle);
    }
}
