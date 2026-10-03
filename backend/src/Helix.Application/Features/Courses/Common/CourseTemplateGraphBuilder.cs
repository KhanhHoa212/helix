using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Courses.Common;

internal static class CourseTemplateGraphBuilder
{
    public static CourseTemplateGraph Build(
        Course sourceCourse,
        long targetProgramId,
        string targetName,
        bool copyClassTemplates,
        bool copyWeeklySchedules)
    {
        var duplicatedCourse = new Course
        {
            ProgramId = targetProgramId,
            Name = targetName.Trim(),
            Level = sourceCourse.Level,
            Goal = sourceCourse.Goal,
            Description = sourceCourse.Description,
            Status = CourseStatus.Active
        };

        var schedulesCopiedCount = 0;
        var classCopies = new List<ClassTemplatePair>();
        if (!copyClassTemplates)
        {
            return new CourseTemplateGraph(
                duplicatedCourse,
                classCopies,
                schedulesCopiedCount);
        }

        foreach (var sourceClass in sourceCourse.Classes.OrderBy(classEntity => classEntity.Id))
        {
            if (sourceClass.Capacity is < 1 or > 200)
            {
                throw new ConflictException(
                    $"Sức chứa của lớp nguồn \"{sourceClass.Name}\" không còn phù hợp " +
                    "với quy tắc hiện tại (1 đến 200 học viên). " +
                    "Vui lòng cập nhật lớp nguồn trước khi nhân bản.");
            }

            List<ClassScheduleSlot>? copiedSlots = null;
            if (copyWeeklySchedules && sourceClass.ScheduleSlots is { Count: > 0 })
            {
                copiedSlots = sourceClass.ScheduleSlots
                    .Select(slot => new ClassScheduleSlot(
                        slot.DayOfWeek,
                        slot.StartTime,
                        slot.EndTime))
                    .ToList();

                try
                {
                    ScheduleFormatter.ValidateSlots(copiedSlots);
                }
                catch (ArgumentException exception)
                {
                    throw new ConflictException(
                        $"Lịch học của lớp nguồn \"{sourceClass.Name}\" không còn hợp lệ " +
                        $"và không thể sao chép. {exception.Message}");
                }

                schedulesCopiedCount++;
            }

            var duplicatedClass = new Class
            {
                Name = sourceClass.Name,
                Capacity = sourceClass.Capacity,
                Status = ClassStatus.Upcoming,
                MentorId = null,
                StartDate = null,
                EndDate = null,
                ScheduleSlots = copiedSlots,
                SchedulePattern = ScheduleFormatter.FormatSchedulePattern(copiedSlots)
            };
            duplicatedCourse.Classes.Add(duplicatedClass);
            classCopies.Add(new ClassTemplatePair(sourceClass, duplicatedClass));
        }

        return new CourseTemplateGraph(
            duplicatedCourse,
            classCopies,
            schedulesCopiedCount);
    }
}

internal record ClassTemplatePair(Class Source, Class Target);

internal record CourseTemplateGraph(
    Course Course,
    IReadOnlyList<ClassTemplatePair> ClassCopies,
    int WeeklySchedulesCopiedCount);
