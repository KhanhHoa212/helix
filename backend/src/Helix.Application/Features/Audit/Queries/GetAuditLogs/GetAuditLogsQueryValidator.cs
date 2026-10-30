using FluentValidation;

namespace Helix.Application.Features.Audit.Queries.GetAuditLogs;

public class GetAuditLogsQueryValidator : AbstractValidator<GetAuditLogsQuery>
{
    public GetAuditLogsQueryValidator()
    {
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
        RuleFor(query => query)
            .Must(query => ((long)query.PageNumber - 1) * query.PageSize <= int.MaxValue)
            .WithMessage("The requested page is outside the supported range.");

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
