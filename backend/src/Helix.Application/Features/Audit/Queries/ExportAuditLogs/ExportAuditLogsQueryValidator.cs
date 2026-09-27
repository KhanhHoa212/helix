using FluentValidation;

namespace Helix.Application.Features.Audit.Queries.ExportAuditLogs;

public class ExportAuditLogsQueryValidator : AbstractValidator<ExportAuditLogsQuery>
{
    public ExportAuditLogsQueryValidator()
    {
        RuleFor(query => query.Format).IsInEnum();
        When(query => query.Action is not null, () =>
        {
            RuleFor(query => query.Action!)
                .MaximumLength(100).WithMessage("Action must not exceed 100 characters.");
        });

        When(query => query.EntityType is not null, () =>
        {
            RuleFor(query => query.EntityType!)
                .MaximumLength(100).WithMessage("EntityType must not exceed 100 characters.");
        });

        When(query => query.SearchTerm is not null, () =>
        {
            RuleFor(query => query.SearchTerm!)
                .MaximumLength(200).WithMessage("SearchTerm must not exceed 200 characters.");
        });

        RuleFor(query => query.To)
            .GreaterThanOrEqualTo(query => query.From!.Value)
            .When(query => query.From.HasValue && query.To.HasValue)
            .WithMessage("To must be greater than or equal to From.");
    }
}
