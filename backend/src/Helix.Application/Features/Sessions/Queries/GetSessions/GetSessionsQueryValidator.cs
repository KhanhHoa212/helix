using FluentValidation;

namespace Helix.Application.Features.Sessions.Queries.GetSessions;

public class GetSessionsQueryValidator : AbstractValidator<GetSessionsQuery>
{
    public GetSessionsQueryValidator()
    {
        RuleFor(query => query.ClassId).GreaterThan(0).When(query => query.ClassId.HasValue);
        RuleFor(query => query.CourseId).GreaterThan(0).When(query => query.CourseId.HasValue);
        RuleFor(query => query.ProgramId).GreaterThan(0).When(query => query.ProgramId.HasValue);
        RuleFor(query => query.MentorId).GreaterThan(0).When(query => query.MentorId.HasValue);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
        RuleFor(query => query.Status).IsInEnum().When(query => query.Status.HasValue);
        RuleFor(query => query.ToDate)
            .GreaterThanOrEqualTo(query => query.FromDate)
            .When(query => query.FromDate.HasValue && query.ToDate.HasValue);
    }
}
