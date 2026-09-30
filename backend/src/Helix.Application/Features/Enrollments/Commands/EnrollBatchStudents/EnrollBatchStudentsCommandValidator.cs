using FluentValidation;

namespace Helix.Application.Features.Enrollments.Commands.EnrollBatchStudents;

public class EnrollBatchStudentsCommandValidator : AbstractValidator<EnrollBatchStudentsCommand>
{
    public EnrollBatchStudentsCommandValidator()
    {
        RuleFor(x => x.BatchId)
            .GreaterThan(0).WithMessage("Batch ID must be greater than 0.");

        RuleFor(x => x.ClassId)
            .GreaterThan(0).WithMessage("Class ID must be greater than 0.");
    }
}
