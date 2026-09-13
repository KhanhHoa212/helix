namespace Helix.Application.Features.Lookups;

public static class LearningProfileLookups
{
    public static readonly IReadOnlyList<LearningLevelOption> LearningLevels =
    [
        new("Beginner", "Mới bắt đầu / Mất gốc", "Chưa có nền tảng, cần lộ trình từ đầu.", "Beginner"),
        new("A1", "A1 (Cơ bản)", "CEFR A1 — hiểu và dùng câu đơn giản hằng ngày.", "Beginner"),
        new("A2", "A2 (Sơ cấp)", "CEFR A2 — giao tiếp cơ bản về chủ đề quen thuộc.", "Elementary"),
        new("B1", "B1 (Trung cấp)", "CEFR B1 — xử lý hầu hết tình huống khi đi lại.", "Intermediate"),
        new("B2", "B2 (Trung cấp khá)", "CEFR B2 — giao tiếp trôi chảy với người bản xứ.", "Intermediate"),
        new("C1", "C1 (Cao cấp)", "CEFR C1 — dùng linh hoạt trong học thuật và công việc.", "Intermediate"),
    ];

    public static readonly IReadOnlySet<string> LearningLevelValues =
        new HashSet<string>(LearningLevels.Select(x => x.Value), StringComparer.Ordinal);

    public static readonly IReadOnlyList<LookupOption> DeviceOptions =
    [
        new("Laptop", "Máy tính cá nhân (Laptop/PC)"),
        new("Smartphone", "Điện thoại thông minh / Tablet"),
        new("Headset", "Tai nghe có micro (Headset)"),
        new("Stable Internet", "Internet wifi ổn định"),
    ];

    public static readonly IReadOnlySet<string> DeviceValues =
        new HashSet<string>(DeviceOptions.Select(x => x.Value), StringComparer.Ordinal);


    /// TODO (long-term): move to a Coordinator-managed <c>schedule_options</c> table
    /// and serve distinct <c>classes.schedule_pattern</c> values dynamically.
    public static readonly IReadOnlyList<ScheduleOption> ScheduleOptions =
    [
        new("Tối 2-4-6", "Tối Thứ 2 - 4 - 6", ["Mon", "Wed", "Fri"], "Evening"),
        new("Tối 3-5-7", "Tối Thứ 3 - 5 - 7", ["Tue", "Thu", "Sat"], "Evening"),
        new("Sáng T7-CN", "Sáng Thứ 7 - Chủ Nhật", ["Sat", "Sun"], "Morning"),
        new("Tối T7-CN", "Tối Thứ 7 - Chủ Nhật", ["Sat", "Sun"], "Evening"),
    ];

    public static readonly IReadOnlySet<string> ScheduleValues =
        new HashSet<string>(ScheduleOptions.Select(x => x.Value), StringComparer.Ordinal);
}

public record LookupOption(string Value, string Label);

public record LearningLevelOption(
    string Value,
    string Label,
    string Description,
    string CourseLevel);

public record ScheduleOption(
    string Value,
    string Label,
    IReadOnlyList<string> Days,
    string TimeSlot);
