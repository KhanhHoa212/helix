using FluentValidation;

namespace Helix.Application.Features.Attendance.Queries.GetSessionAttendance;

public class GetSessionAttendanceQueryValidator : AbstractValidator<GetSessionAttendanceQuery>
{
    public GetSessionAttendanceQueryValidator()
    {
        RuleFor(query => query.SessionId).GreaterThan(0);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
    }
}
