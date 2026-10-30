using FluentValidation;
using Helix.Application.Features.Classes.DTOs;

namespace Helix.Application.Features.Classes.Commands.UpdateClass;

public class UpdateClassCommandValidator : AbstractValidator<UpdateClassCommand>
{
    public UpdateClassCommandValidator()
    {
        RuleFor(x => x.Id)
            .GreaterThan(0).WithMessage("Id lớp học không hợp lệ.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên lớp học không được để trống.")
            .MaximumLength(200).WithMessage("Tên lớp học không được vượt quá 200 ký tự.");

        RuleFor(x => x.Capacity)
            .GreaterThan((short)0).WithMessage("Sĩ số lớp học phải lớn hơn 0.")
            .LessThanOrEqualTo((short)200).WithMessage("Sĩ số lớp học không được vượt quá 200 học viên.");

        RuleFor(x => x.Status)
            .IsInEnum().WithMessage("Trạng thái lớp học không hợp lệ.");

        RuleFor(x => x.SchedulePattern)
            .MaximumLength(255).WithMessage("Mô tả lịch học không được vượt quá 255 ký tự.");

        RuleForEach(x => x.ScheduleSlots).NotNull().ChildRules(slot =>
        {
            slot.RuleFor(x => x.DayOfWeek).IsInEnum();
            slot.RuleFor(x => x.EndTime).GreaterThan(x => x.StartTime);
        });
        When(x => string.IsNullOrWhiteSpace(x.SchedulePattern), () =>
            RuleFor(x => x.ScheduleSlots).Must(ClassScheduleConfigurationValidator.SummaryFits)
                .WithMessage("The weekly schedule summary exceeds 255 characters. Use fewer distinct time slots."));

        RuleFor(x => x).Must(x => x.StartDate.HasValue == x.EndDate.HasValue)
            .WithMessage("Set both start and end dates.").WithName("EndDate");
        RuleFor(x => x)
            .Must(x => !x.StartDate.HasValue || !x.EndDate.HasValue || x.EndDate >= x.StartDate)
            .WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.")
            .WithName("EndDate");
    }
}
