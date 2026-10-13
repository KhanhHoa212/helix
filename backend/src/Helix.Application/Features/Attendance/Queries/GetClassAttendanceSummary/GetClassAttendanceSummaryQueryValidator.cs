using FluentValidation;

namespace Helix.Application.Features.Attendance.Queries.GetClassAttendanceSummary;

public sealed class GetClassAttendanceSummaryQueryValidator : AbstractValidator<GetClassAttendanceSummaryQuery>
{
    public GetClassAttendanceSummaryQueryValidator()
    {
        RuleFor(query => query.ClassId).GreaterThan(0);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
    }
}
