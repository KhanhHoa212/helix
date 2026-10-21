using Helix.Application.Features.Attendance;
using Helix.Application.Features.Attendance.Commands.RecordAttendance;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Attendance;

public class AttendanceWindowTests
{
    [Theory]
    [InlineData(1, 59, 59, false)]
    [InlineData(2, 0, 0, true)]
    [InlineData(2, 0, 1, true)]
    [InlineData(16, 59, 59, true)]
    [InlineData(17, 0, 0, false)]
    public void IsOpen_AtVietnamTimeBoundaries_UsesStartAndMidnight(int hour, int minute, int second, bool expected)
    {
        var now = new DateTime(2026, 10, 7, hour, minute, second, DateTimeKind.Utc);
        Assert.Equal(expected, AttendanceWindow.IsOpen(new(2026, 10, 7), new(9, 0), now));
    }

    [Theory]
    [InlineData(AttendanceStatus.Present, true)]
    [InlineData(AttendanceStatus.Absent, true)]
    [InlineData(AttendanceStatus.Late, false)]
    [InlineData(AttendanceStatus.Excused, false)]
    [InlineData((AttendanceStatus)99, false)]
    public void Validate_Status_OnlyAcceptsPresentOrAbsent(AttendanceStatus status, bool expected)
    {
        var result = new RecordAttendanceCommandValidator().Validate(new RecordAttendanceCommand(1, 3, status, null));
        Assert.Equal(expected, result.IsValid);
    }
}
