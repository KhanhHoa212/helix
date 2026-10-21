using FluentValidation;

namespace Helix.Application.Features.Classes.Commands.AssignMentor;

public class AssignMentorToClassCommandValidator : AbstractValidator<AssignMentorToClassCommand>
{
    public AssignMentorToClassCommandValidator()
    {
        RuleFor(x => x.ClassId)
            .GreaterThan(0).WithMessage("Id lớp học không hợp lệ.");

        RuleFor(x => x.MentorId)
            .GreaterThan(0).WithMessage("Id giảng viên/mentor không hợp lệ.");
    }
}
