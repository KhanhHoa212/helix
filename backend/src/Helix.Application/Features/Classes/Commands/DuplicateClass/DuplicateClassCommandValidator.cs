using FluentValidation;

namespace Helix.Application.Features.Classes.Commands.DuplicateClass;

public class DuplicateClassCommandValidator : AbstractValidator<DuplicateClassCommand>
{
    public DuplicateClassCommandValidator()
    {
        RuleFor(x => x.SourceClassId)
            .GreaterThan(0).WithMessage("Id lớp học nguồn không hợp lệ.");

        RuleFor(x => x.TargetCourseId)
            .GreaterThan(0).WithMessage("Id khóa học đích không hợp lệ.");

        RuleFor(x => x.NewName)
            .NotEmpty().WithMessage("Tên lớp học không được để trống.")
            .Must(name => !string.IsNullOrWhiteSpace(name)).WithMessage("Tên lớp học không được để trống.")
            .MaximumLength(200).WithMessage("Tên lớp học không được vượt quá 200 ký tự.");
    }
}
