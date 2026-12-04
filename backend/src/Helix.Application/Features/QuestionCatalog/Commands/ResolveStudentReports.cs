using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

/// <summary>
/// Closes every open self-study report of one question version: a coordinator looked and found nothing to fix. An AI draft that
/// was hidden by a report is served again, as long as its content is still what the gate checked. To fix the question instead,
/// the coordinator edits or deletes it; its reports then stay as they are, with the old version.
/// </summary>
public sealed record ResolveStudentReportsCommand(BankType BankType, long QuestionVersionId) : IRequest<int>, IAuditableCommand
{
    string IAuditableCommand.AuditAction => "Catalog.StudentReportsResolved";
    string? IAuditableCommand.AuditEntityType => "Question";
    string? IAuditableCommand.AuditEntityId => QuestionVersionId.ToString(System.Globalization.CultureInfo.InvariantCulture);
}

public sealed class ResolveStudentReportsValidator : AbstractValidator<ResolveStudentReportsCommand>
{
    public ResolveStudentReportsValidator()
    {
        RuleFor(x => x.BankType).Must(x => x == BankType.Practice).WithMessage("Students report questions of the self-study bank only.");
        RuleFor(x => x.QuestionVersionId).GreaterThan(0);
    }
}

public sealed class ResolveStudentReportsHandler(IApplicationDbContext db, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<ResolveStudentReportsCommand, int>
{
    public async Task<int> Handle(ResolveStudentReportsCommand request, CancellationToken ct)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, request.BankType, ct);
        if (!await db.QuestionContentVersions.AnyAsync(v => v.Id == request.QuestionVersionId && v.BankId == bank.BankId, ct))
            throw new NotFoundException("Question version", request.QuestionVersionId);

        var now = new DateTimeOffset(clock.UtcNow, TimeSpan.Zero);
        var open = await db.SelfStudyQuestionReports
            .Where(r => r.QuestionVersionId == request.QuestionVersionId && r.Status == SelfStudyReportStatuses.Open)
            .ToListAsync(ct);
        foreach (var report in open)
        {
            report.Status = SelfStudyReportStatuses.Resolved;
            report.ResolvedBy = actor.Id;
            report.ResolvedAt = now;
        }
        if (open.Count > 0) await db.SaveChangesAsync(ct);
        return open.Count;
    }
}
