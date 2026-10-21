using FluentValidation;

namespace Helix.Application.Features.Programs.Commands.CreateProgram;

public class CreateProgramCommandValidator : AbstractValidator<CreateProgramCommand>
{
    public CreateProgramCommandValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên chương trình không được để trống.")
            .MaximumLength(200).WithMessage("Tên chương trình không được vượt quá 200 ký tự.");

        RuleFor(x => x.Description)
            .MaximumLength(2000).WithMessage("Mô tả không được vượt quá 2000 ký tự.");

        RuleFor(x => x.HopeSchoolLink)
            .MaximumLength(255).WithMessage("Liên kết Hope School không được vượt quá 255 ký tự.");

        RuleFor(x => x.StartDate).NotNull().WithMessage("Start date is required.");
        RuleFor(x => x.EndDate).NotNull().WithMessage("End date is required.");
        RuleFor(x => x)
            .Must(x => !x.StartDate.HasValue || !x.EndDate.HasValue || x.EndDate >= x.StartDate)
            .WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.")
            .WithName("EndDate");
    }
}
