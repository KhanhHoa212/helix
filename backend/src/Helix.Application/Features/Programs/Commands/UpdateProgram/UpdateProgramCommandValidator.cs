using FluentValidation;

namespace Helix.Application.Features.Programs.Commands.UpdateProgram;

public class UpdateProgramCommandValidator : AbstractValidator<UpdateProgramCommand>
{
    public UpdateProgramCommandValidator()
    {
        RuleFor(x => x.Id)
            .GreaterThan(0).WithMessage("Id chương trình không hợp lệ.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên chương trình không được để trống.")
            .MaximumLength(200).WithMessage("Tên chương trình không được vượt quá 200 ký tự.");

        RuleFor(x => x.Description)
            .MaximumLength(2000).WithMessage("Mô tả không được vượt quá 2000 ký tự.");

        RuleFor(x => x.HopeSchoolLink)
            .MaximumLength(500).WithMessage("Liên kết Hope School không được vượt quá 500 ký tự.");

        RuleFor(x => x.Status)
            .IsInEnum().WithMessage("Trạng thái chương trình không hợp lệ.");

        RuleFor(x => x)
            .Must(x => !x.StartDate.HasValue || !x.EndDate.HasValue || x.EndDate >= x.StartDate)
            .WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.")
            .WithName("EndDate");
    }
}
