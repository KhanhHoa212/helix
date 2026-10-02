using FluentValidation;

namespace Helix.Application.Features.Programs.Commands.DuplicateProgram;

public class DuplicateProgramCommandValidator : AbstractValidator<DuplicateProgramCommand>
{
    public DuplicateProgramCommandValidator()
    {
        RuleFor(command => command.SourceProgramId)
            .GreaterThan(0).WithMessage("Id chương trình nguồn không hợp lệ.");

        RuleFor(command => command.NewName)
            .NotEmpty().WithMessage("Tên chương trình không được để trống.")
            .Must(name => !string.IsNullOrWhiteSpace(name))
            .WithMessage("Tên chương trình không được để trống.")
            .MaximumLength(200)
            .WithMessage("Tên chương trình không được vượt quá 200 ký tự.");

        RuleFor(command => command.CopyClassTemplates)
            .Equal(false)
            .When(command => !command.CopyCourses)
            .WithMessage("Chỉ có thể sao chép lớp mẫu khi sao chép khóa học.");

        RuleFor(command => command.CopyWeeklySchedules)
            .Equal(false)
            .When(command => !command.CopyClassTemplates)
            .WithMessage("Chỉ có thể sao chép lịch học khi sao chép lớp mẫu.");

        RuleFor(command => command.CopyAssignments)
            .Equal(false)
            .When(command => !command.CopyClassTemplates)
            .WithMessage("Chỉ có thể sao chép bài tập khi sao chép lớp mẫu.");

        RuleFor(command => command.CopyMaterials)
            .Equal(false)
            .When(command => !command.CopyClassTemplates)
            .WithMessage("Chỉ có thể sao chép tài liệu khi sao chép lớp mẫu.");
    }
}
