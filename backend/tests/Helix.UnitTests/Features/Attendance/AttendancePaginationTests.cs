using Helix.Application.Features.Attendance.Queries.GetClassAttendanceSummary;
using Helix.Application.Features.Attendance.Queries.GetSessionAttendance;

namespace Helix.UnitTests.Features.Attendance;

public class AttendancePaginationTests
{
    [Theory]
    [InlineData(int.MaxValue, 100, false)]
    [InlineData(21474837, 100, true)]
    [InlineData(21474838, 100, false)]
    [InlineData(int.MaxValue, 1, true)]
    public void Validate_PageOffsetBoundary_RejectsIntegerOverflow(int pageNumber, int pageSize, bool valid)
    {
        var roster = new GetSessionAttendanceQueryValidator()
            .Validate(new GetSessionAttendanceQuery(1, pageNumber, pageSize));
        var summary = new GetClassAttendanceSummaryQueryValidator()
            .Validate(new GetClassAttendanceSummaryQuery(1, pageNumber, pageSize));

        Assert.Equal(valid, roster.IsValid);
        Assert.Equal(valid, summary.IsValid);
    }
}
