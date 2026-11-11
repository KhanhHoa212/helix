using System.Globalization;
using FluentValidation;
using FluentValidation.Results;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

public sealed record CatalogQuestionDetailLabelResult(long QuestionId, string? DetailLabel, DateTimeOffset UpdatedAt);

public sealed record UpdateQuestionDetailLabelCommand(BankType BankType, long QuestionId, string? DetailLabel)
    : IRequest<CatalogQuestionDetailLabelResult>, IAuditableCommand
{
    public string AuditAction => "Catalog.DetailLabelChanged";
    public string AuditEntityType => "Question";
    public string AuditEntityId => QuestionId.ToString(CultureInfo.InvariantCulture);
    public string AuditDetails =>
        $"Bank={BankType}; QuestionId={QuestionId}; DetailLabel={CatalogDetailLabel.NormalizeDisplay(DetailLabel) ?? "<cleared>"}";
}

internal static class CatalogDetailLabelValidation
{
    public static void Validate<T>(string? raw, ValidationContext<T> context)
    {
        var display = CatalogDetailLabel.NormalizeDisplay(raw);
        if (display is null)
            return;

        if (display.Length > CatalogDetailLabel.MaxLength)
        {
            context.AddFailure(new ValidationFailure(
                "DetailLabel",
                $"Detail label must be {CatalogDetailLabel.MaxLength} characters or fewer.")
            {
                ErrorCode = "CATALOG_DETAIL_LABEL_TOO_LONG"
            });
            return;
        }

        if (CatalogDetailLabel.ToKey(display).Length == 0)
        {
            context.AddFailure(new ValidationFailure(
                "DetailLabel",
                "Detail label must include letters or numbers.")
            {
                ErrorCode = "CATALOG_DETAIL_LABEL_INVALID"
            });
        }
    }
}

public sealed class UpdateQuestionDetailLabelValidator : AbstractValidator<UpdateQuestionDetailLabelCommand>
{
    public UpdateQuestionDetailLabelValidator()
    {
        RuleFor(x => x.BankType).Must(x => x is BankType.Placement or BankType.Practice);
        RuleFor(x => x.QuestionId).GreaterThan(0);
        RuleFor(x => x.DetailLabel).Custom(CatalogDetailLabelValidation.Validate);
    }
}

public sealed class UpdateQuestionDetailLabelHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<UpdateQuestionDetailLabelCommand, CatalogQuestionDetailLabelResult>
{
    public async Task<CatalogQuestionDetailLabelResult> Handle(
        UpdateQuestionDetailLabelCommand request,
        CancellationToken token)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, token);
        CatalogQuestionDetailLabelResult result = null!;

        await db.ExecuteCatalogAuthoringAsync(async ct =>
        {
            var bank = await CatalogAuthoringAccess.BankAsync(db, request.BankType, ct);
            var current = await db.QuestionContentVersions.AsNoTracking()
                .Where(q => q.QuestionId == request.QuestionId && q.BankId == bank.BankId && q.DeletedAt == null)
                .OrderByDescending(q => q.IsCurrentForSelection)
                .ThenByDescending(q => q.VersionNumber)
                .FirstOrDefaultAsync(ct)
                ?? throw new NotFoundException("Catalog question", request.QuestionId);

            var now = DateTimeOffset.UtcNow;
            var savedLabel = await CatalogDraftWriter.UpsertDetailLabelAsync(
                db,
                bank.BankId,
                current.SkillAreaId,
                request.QuestionId,
                request.DetailLabel,
                actor.Id,
                preserveExistingSkillArea: false,
                now,
                ct);

            result = new(request.QuestionId, savedLabel, now);
        }, token);

        return result;
    }
}

