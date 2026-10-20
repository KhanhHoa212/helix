using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Queries.GetBatchEnrollmentPreview;

public class GetBatchEnrollmentPreviewQueryHandler(IApplicationDbContext db, ICurrentUserService currentUser)
    : IRequestHandler<GetBatchEnrollmentPreviewQuery, BatchEnrollmentPreviewDto>
{
    public async Task<BatchEnrollmentPreviewDto> Handle(GetBatchEnrollmentPreviewQuery request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(db, currentUser, token);
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator))
            throw new ForbiddenAccessException("Only academic administrators may preview enrollment.");
        var batch = await db.ImportBatches.AsNoTracking().Include(b => b.Rows)
            .SingleOrDefaultAsync(b => b.Id == request.BatchId, token)
            ?? throw new NotFoundException(nameof(ImportBatch), request.BatchId);
        if (batch.Status != ImportBatchStatus.Approved)
            throw new ConflictException("Only approved import batches can be enrolled.");
        var target = await db.Classes.AsNoTracking().Include(c => c.Course).ThenInclude(c => c.Program)
            .Include(c => c.Enrollments).SingleOrDefaultAsync(c => c.Id == request.ClassId, token)
            ?? throw new NotFoundException(nameof(Class), request.ClassId);
        AcademicDeliveryPolicy.RequireOpenCourse(target.Course.Status, target.Course.Program.Status);
        if (target.Status is ClassStatus.Completed or ClassStatus.Archived)
            throw new ConflictException("This class is closed to new enrollment.");
        var plan = await BatchEnrollmentPlan.BuildAsync(db, batch, target, null, token);
        var reason = plan.ToEnroll.Count == 0 ? "No new eligible students remain for this class."
            : plan.ActiveCount + plan.ToEnroll.Count > target.Capacity ? "The class does not have enough remaining seats." : null;
        return new(plan.Candidates.Count, plan.AlreadyEnrolled, plan.ToEnroll.Count,
            plan.ActiveCount, target.Capacity, reason is null, reason, plan.Version, target.Name);
    }
}
