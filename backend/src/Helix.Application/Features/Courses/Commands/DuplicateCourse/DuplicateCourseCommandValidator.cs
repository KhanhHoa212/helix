using FluentValidation;

namespace Helix.Application.Features.Courses.Commands.DuplicateCourse;

public class DuplicateCourseCommandValidator : AbstractValidator<DuplicateCourseCommand>
{
    public DuplicateCourseCommandValidator()
    {
        RuleFor(command => command.SourceCourseId)
            .GreaterThan(0).WithMessage("Id khóa học nguồn không hợp lệ.");

        RuleFor(command => command.TargetProgramId)
            .GreaterThan(0).WithMessage("Id chương trình đích không hợp lệ.");

        RuleFor(command => command.NewName)
            .NotEmpty().WithMessage("Tên khóa học không được để trống.")
            .Must(name => !string.IsNullOrWhiteSpace(name))
            .WithMessage("Tên khóa học không được để trống.")
            .MaximumLength(200)
            .WithMessage("Tên khóa học không được vượt quá 200 ký tự.");

        RuleFor(command => command.CopyWeeklySchedules)
            .Equal(false)
            .When(command => !command.CopyClassTemplates)
            .WithMessage("Chỉ có thể sao chép lịch học khi sao chép các lớp mẫu.");

        RuleFor(command => command.CopyAssignments)
            .Equal(false)
            .When(command => !command.CopyClassTemplates)
            .WithMessage("Chỉ có thể sao chép bài tập khi sao chép các lớp mẫu.");

        RuleFor(command => command.CopyMaterials)
            .Equal(false)
            .When(command => !command.CopyClassTemplates)
            .WithMessage("Chỉ có thể sao chép tài liệu khi sao chép các lớp mẫu.");
    }
}
