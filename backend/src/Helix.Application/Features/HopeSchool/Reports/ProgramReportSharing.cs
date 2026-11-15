using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Reports;

public sealed record GetProgramReportSharingQuery(long ProgramId) : IRequest<ProgramReportSharingDto>;

/// <summary>Coordinator/Admin switch: share this program's report with Hope School or not.</summary>
public sealed record SetProgramReportSharingCommand(long ProgramId, bool Shared)
    : IRequest<ProgramReportSharingDto>, IAuditableCommand
{
    public string AuditAction => "HopeSchoolReport.SharingChanged";
    public string AuditEntityType => "Program";
    public string AuditEntityId => ProgramId.ToString();
    public string AuditDetails => Shared
        ? "Program report shared with Hope School."
        : "Program report no longer shared with Hope School.";
}

internal static class ProgramReportSharingAccess
{
    public static void RequireManager(AuthenticatedActor actor)
    {
        if (actor.Role is not (UserRole.Coordinator or UserRole.Admin))
            throw new ForbiddenAccessException("Only coordinators and administrators decide what is shared with Hope School.", "HOPE_REPORT_SHARING_FORBIDDEN");
    }
}

public class GetProgramReportSharingQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetProgramReportSharingQuery, ProgramReportSharingDto>
{
    public async Task<ProgramReportSharingDto> Handle(GetProgramReportSharingQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        ProgramReportSharingAccess.RequireManager(actor);

        return await context.Programs.AsNoTracking()
            .Where(p => p.Id == request.ProgramId)
            .Select(p => new ProgramReportSharingDto(p.Id, p.Name, p.Status.ToString(), p.ShareReportWithHopeSchool))
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Program), request.ProgramId);
    }
}

public class SetProgramReportSharingCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<SetProgramReportSharingCommand, ProgramReportSharingDto>
{
    public async Task<ProgramReportSharingDto> Handle(SetProgramReportSharingCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        ProgramReportSharingAccess.RequireManager(actor);

        var program = await context.Programs
            .FirstOrDefaultAsync(p => p.Id == request.ProgramId, cancellationToken)
            ?? throw new NotFoundException(nameof(Program), request.ProgramId);

        if (program.ShareReportWithHopeSchool != request.Shared)
        {
            // UpdatedAt is left alone on purpose: it guards the program editor's concurrency,
            // and this switch must not make an open editor report a conflict. The audit log
            // records who changed the switch and when.
            program.ShareReportWithHopeSchool = request.Shared;
            await context.SaveChangesAsync(cancellationToken);
        }

        return new ProgramReportSharingDto(program.Id, program.Name, program.Status.ToString(), program.ShareReportWithHopeSchool);
    }
}
