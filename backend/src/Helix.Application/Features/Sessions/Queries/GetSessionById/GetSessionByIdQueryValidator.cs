using FluentValidation;

namespace Helix.Application.Features.Sessions.Queries.GetSessionById;

public class GetSessionByIdQueryValidator : AbstractValidator<GetSessionByIdQuery>
{
    public GetSessionByIdQueryValidator()
    {
        RuleFor(x => x.SessionId)
            .GreaterThan(0).WithMessage("Session is required.");
    }
}
