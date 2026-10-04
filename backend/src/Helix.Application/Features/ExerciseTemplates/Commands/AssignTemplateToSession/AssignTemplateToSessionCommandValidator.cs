using FluentValidation;

namespace Helix.Application.Features.ExerciseTemplates.Commands.AssignTemplateToSession;

public class AssignTemplateToSessionCommandValidator : AbstractValidator<AssignTemplateToSessionCommand>
{
    public AssignTemplateToSessionCommandValidator()
    {
        RuleFor(x => x.TemplateId).GreaterThan(0);
        RuleFor(x => x.ClassId).GreaterThan(0);
        RuleFor(x => x.SessionId).GreaterThan(0).When(x => x.SessionId.HasValue);
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255);
        RuleFor(x => x.Deadline).NotEqual(default(DateTimeOffset));
    }
}
