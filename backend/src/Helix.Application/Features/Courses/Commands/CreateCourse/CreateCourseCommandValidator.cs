using FluentValidation;

namespace Helix.Application.Features.Courses.Commands.CreateCourse;

public class CreateCourseCommandValidator : AbstractValidator<CreateCourseCommand>
{
    public CreateCourseCommandValidator()
    {
        RuleFor(x => x.ProgramId)
            .GreaterThan(0).WithMessage("Id chương trình không hợp lệ.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên khóa học không được để trống.")
            .MaximumLength(200).WithMessage("Tên khóa học không được vượt quá 200 ký tự.");

        RuleFor(x => x.Level)
            .IsInEnum().WithMessage("Trình độ khóa học không hợp lệ.");

        RuleFor(x => x.Goal)
            .MaximumLength(1000).WithMessage("Mục tiêu đầu ra không được vượt quá 1000 ký tự.");

        RuleFor(x => x.Description)
            .MaximumLength(2000).WithMessage("Mô tả không được vượt quá 2000 ký tự.");
    }
}
