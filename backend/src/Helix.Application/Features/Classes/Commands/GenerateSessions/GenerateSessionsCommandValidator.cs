using FluentValidation;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public class GenerateSessionsCommandValidator : AbstractValidator<GenerateSessionsCommand>
{
    public GenerateSessionsCommandValidator()
    {
        RuleFor(x => x.ClassId)
            .GreaterThan(0).WithMessage("Id lớp học không hợp lệ.");

        RuleFor(x => x)
            .Must(HasScheduleDefinition)
            .WithMessage("Cần cung cấp ít nhất một khung giờ hoặc lịch học theo ngày.")
            .WithName("Slots");

        RuleFor(x => x)
            .Must(x => x.EndDate >= x.StartDate)
            .WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.")
            .WithName("EndDate");

        RuleFor(x => x)
            .Must(x => HasStructuredSlots(x) ||
                (x.StartTime.HasValue && x.EndTime.HasValue && x.EndTime > x.StartTime))
            .WithMessage("Giờ kết thúc buổi học phải sau giờ bắt đầu.")
            .WithName("EndTime");

        RuleForEach(x => x.Slots)
            .ChildRules(slot =>
            {
                slot.RuleFor(x => x.EndTime)
                    .GreaterThan(x => x.StartTime)
                    .WithMessage("Giờ kết thúc của khung giờ phải sau giờ bắt đầu.");
            })
            .When(HasStructuredSlots);

        RuleFor(x => x.MeetingLink)
            .MaximumLength(500).WithMessage("Đường dẫn phòng học không được vượt quá 500 ký tự.");
    }

    private static bool HasStructuredSlots(GenerateSessionsCommand command) =>
        command.Slots is { Count: > 0 };

    private static bool HasScheduleDefinition(GenerateSessionsCommand command) =>
        HasStructuredSlots(command) ||
        (command.DaysOfWeek is { Count: > 0 } && command.StartTime.HasValue && command.EndTime.HasValue);
}
