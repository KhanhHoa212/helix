using Helix.Domain.Entities;

namespace Helix.Application.Features.Classes.Common;

public static class ScheduleFormatter
{
    public static string ToVietnameseDayOfWeek(DayOfWeek day) => day switch
    {
        DayOfWeek.Monday => "T2",
        DayOfWeek.Tuesday => "T3",
        DayOfWeek.Wednesday => "T4",
        DayOfWeek.Thursday => "T5",
        DayOfWeek.Friday => "T6",
        DayOfWeek.Saturday => "T7",
        DayOfWeek.Sunday => "CN",
        _ => day.ToString()
    };

    public static int GetVietnameseDaySortOrder(DayOfWeek day) => day switch
    {
        DayOfWeek.Monday => 1,
        DayOfWeek.Tuesday => 2,
        DayOfWeek.Wednesday => 3,
        DayOfWeek.Thursday => 4,
        DayOfWeek.Friday => 5,
        DayOfWeek.Saturday => 6,
        DayOfWeek.Sunday => 7,
        _ => 8
    };

    /// <summary>
    /// Formats a list of schedule slots into a clean Vietnamese summary string,
    /// e.g. "T2, T4 (18:00 - 19:30)" or "T2 (18:00 - 19:30), T4 (19:30 - 21:00)".
    /// </summary>
    public static string? FormatSchedulePattern(IEnumerable<ClassScheduleSlot>? slots)
    {
        if (slots == null) return null;

        var slotList = slots
            .OrderBy(s => GetVietnameseDaySortOrder(s.DayOfWeek))
            .ToList();

        if (slotList.Count == 0) return null;

        // Group slots by time interval
        var groups = slotList
            .GroupBy(s => (s.StartTime, s.EndTime))
            .ToList();

        var groupStrings = groups.Select(g =>
        {
            var days = string.Join(", ", g.Select(s => ToVietnameseDayOfWeek(s.DayOfWeek)));
            return $"{days} ({g.Key.StartTime:HH\\:mm} - {g.Key.EndTime:HH\\:mm})";
        });

        return string.Join(", ", groupStrings);
    }

    /// <summary>
    /// Checks if two slots fall on the same day and have overlapping time windows.
    /// Adjacent times (e.g. 18:00-19:30 and 19:30-21:00) do NOT overlap.
    /// </summary>
    public static bool DoSlotsConflict(ClassScheduleSlot s1, ClassScheduleSlot s2)
    {
        if (s1.DayOfWeek != s2.DayOfWeek) return false;
        return s1.StartTime < s2.EndTime && s1.EndTime > s2.StartTime;
    }

    /// <summary>
    /// Checks if two date ranges overlap.
    /// </summary>
    public static bool DoDateRangesOverlap(
        DateOnly? start1, DateOnly? end1,
        DateOnly? start2, DateOnly? end2)
    {
        // If neither class has dates, assume potential overlap
        if (!start1.HasValue || !start2.HasValue) return true;

        if (end1.HasValue && end2.HasValue)
        {
            return start1.Value <= end2.Value && end1.Value >= start2.Value;
        }

        if (end1.HasValue)
        {
            return start2.Value <= end1.Value;
        }

        if (end2.HasValue)
        {
            return start1.Value <= end2.Value;
        }

        return true;
    }

    /// <summary>
    /// Checks if any slots in slots1 conflict with any slots in slots2.
    /// Returns the first conflicting pair if found.
    /// </summary>
    public static (ClassScheduleSlot Slot1, ClassScheduleSlot Slot2)? FindSlotConflict(
        IEnumerable<ClassScheduleSlot>? slots1,
        IEnumerable<ClassScheduleSlot>? slots2)
    {
        if (slots1 == null || slots2 == null) return null;

        foreach (var s1 in slots1)
        {
            foreach (var s2 in slots2)
            {
                if (DoSlotsConflict(s1, s2))
                {
                    return (s1, s2);
                }
            }
        }

        return null;
    }

    /// <summary>
    /// Validates individual slot integrity (StartTime < EndTime) and checks for self-conflicts.
    /// </summary>
    public static void ValidateSlots(IEnumerable<ClassScheduleSlot>? slots)
    {
        if (slots == null) return;

        var list = slots.ToList();
        for (int i = 0; i < list.Count; i++)
        {
            var s = list[i];
            if (s.StartTime >= s.EndTime)
            {
                var dayStr = ToVietnameseDayOfWeek(s.DayOfWeek);
                throw new ArgumentException($"Khung giờ của {dayStr} không hợp lệ: Giờ bắt đầu ({s.StartTime:HH\\:mm}) phải trước giờ kết thúc ({s.EndTime:HH\\:mm}).");
            }

            for (int j = i + 1; j < list.Count; j++)
            {
                if (DoSlotsConflict(s, list[j]))
                {
                    var dayStr = ToVietnameseDayOfWeek(s.DayOfWeek);
                    throw new ArgumentException($"Có hai khung giờ bị trùng nhau trong cùng ngày {dayStr} ({s.StartTime:HH\\:mm}-{s.EndTime:HH\\:mm} và {list[j].StartTime:HH\\:mm}-{list[j].EndTime:HH\\:mm}).");
                }
            }
        }
    }
}
