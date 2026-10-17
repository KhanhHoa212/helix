using FluentValidation;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Classes.DTOs;

public class ClassScheduleConfigurationValidator : AbstractValidator<ClassScheduleConfigurationDto>
{
    public ClassScheduleConfigurationValidator()
    {
        RuleFor(x => x.StartDate).NotEmpty();
        RuleFor(x => x.EndDate).NotEmpty().GreaterThanOrEqualTo(x => x.StartDate);
        RuleFor(x => x.Slots).NotEmpty().Must(slots => slots is null || slots.Count <= 28)
            .WithMessage("Use at most 28 weekly slots.");
        RuleFor(x => x.Slots).Must(SummaryFits)
            .WithMessage("The weekly schedule summary exceeds 255 characters. Use fewer distinct time slots.");
        RuleForEach(x => x.Slots).NotNull().ChildRules(slot =>
        {
            slot.RuleFor(x => x.DayOfWeek).IsInEnum();
            slot.RuleFor(x => x.EndTime).GreaterThan(x => x.StartTime);
        });
    }

    internal static bool SummaryFits(List<ClassScheduleSlotDto>? slots) => slots is null
        || slots.Any(s => s is null)
        || (ScheduleFormatter.FormatSchedulePattern(slots.Select(s => new ClassScheduleSlot(s.DayOfWeek, s.StartTime, s.EndTime)))?.Length ?? 0) <= 255;
}
