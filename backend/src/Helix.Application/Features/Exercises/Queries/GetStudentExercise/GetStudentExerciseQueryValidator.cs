using FluentValidation;

namespace Helix.Application.Features.Exercises.Queries.GetStudentExercise;

public class GetStudentExerciseQueryValidator : AbstractValidator<GetStudentExerciseQuery>
{
    public GetStudentExerciseQueryValidator() => RuleFor(x => x.AssignmentId).GreaterThan(0);
}
