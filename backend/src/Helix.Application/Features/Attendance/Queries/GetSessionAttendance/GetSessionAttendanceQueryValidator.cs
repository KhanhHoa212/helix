using FluentValidation;

namespace Helix.Application.Features.Attendance.Queries.GetSessionAttendance;

public class GetSessionAttendanceQueryValidator : AbstractValidator<GetSessionAttendanceQuery>
{
    public GetSessionAttendanceQueryValidator()
    {
        RuleFor(query => query.SessionId).GreaterThan(0);
    }
}
