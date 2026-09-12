using FluentValidation;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public class GenerateSessionsCommandValidator : AbstractValidator<GenerateSessionsCommand>
{
    public GenerateSessionsCommandValidator()
    {
        RuleFor(x => x.ClassId)
            .GreaterThan(0).WithMessage("Id lớp học không hợp lệ.");

        RuleFor(x => x.DaysOfWeek)
            .NotEmpty().WithMessage("Cần chọn ít nhất một thứ trong tuần để sinh lịch học.");

        RuleFor(x => x)
            .Must(x => x.EndDate >= x.StartDate)
            .WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.")
            .WithName("EndDate");

        RuleFor(x => x)
            .Must(x => x.EndTime > x.StartTime)
            .WithMessage("Giờ kết thúc buổi học phải sau giờ bắt đầu.")
            .WithName("EndTime");

        RuleFor(x => x.MeetingLink)
            .MaximumLength(500).WithMessage("Đường dẫn phòng học không được vượt quá 500 ký tự.");
    }
}
