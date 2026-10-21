using FluentValidation;
using Helix.Application.Features.Classes.DTOs;

namespace Helix.Application.Features.Classes.Commands.CreateClass;

public class CreateClassCommandValidator : AbstractValidator<CreateClassCommand>
{
    public CreateClassCommandValidator()
    {
        RuleFor(x => x.CourseId)
            .GreaterThan(0).WithMessage("Id khóa học không hợp lệ.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên lớp học không được để trống.")
            .MaximumLength(200).WithMessage("Tên lớp học không được vượt quá 200 ký tự.");

        RuleFor(x => x.Capacity)
            .GreaterThan((short)0).WithMessage("Sĩ số lớp học phải lớn hơn 0.")
            .LessThanOrEqualTo((short)200).WithMessage("Sĩ số lớp học không được vượt quá 200 học viên.");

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

        RuleFor(x => x.StartDate).NotNull().WithMessage("Start date is required.");
        RuleFor(x => x.EndDate).NotNull().WithMessage("End date is required.");
        RuleFor(x => x)
            .Must(x => !x.StartDate.HasValue || !x.EndDate.HasValue || x.EndDate >= x.StartDate)
            .WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.")
            .WithName("EndDate");
    }
}
