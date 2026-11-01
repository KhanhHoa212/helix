using Helix.Application.Features.Dashboard.Reports;
using Helix.Application.Features.HopeSchool.Queries.GetHopeMonitoring;

namespace Helix.UnitTests.Features.Dashboard;

public class MonitoringFilterContractTests
{
    [Theory]
    [InlineData("learning", "NoEvidence", false)]
    [InlineData("students", "NoEvidence", true)]
    [InlineData("learning", "MissingWork", true)]
    [InlineData("students", "MissingMentor", false)]
    [InlineData("operations", "MissingMentor", false)]
    public void Hope_GetAndExport_RejectUnsupportedViewProblems(string view, string problem, bool valid)
    {
        Assert.Equal(valid, new GetHopeMonitoringQueryValidator().Validate(new GetHopeMonitoringQuery { View = view, Problem = problem }).IsValid);
        Assert.Equal(valid, new CreateMonitoringReportValidator().Validate(new CreateMonitoringReportCommand { View = view, Problem = problem }.ForHope()).IsValid);
    }
    [Theory]
    [InlineData("learning", "priority", true)]
    [InlineData("learning", "score", true)]
    [InlineData("learning", "name", true)]
    [InlineData("students", "unrecorded", true)]
    [InlineData("students", "priority", false)]
    [InlineData("students", "missing", true)]
    public void Hope_GetAndExport_UseTheSameViewSorts(string view, string sort, bool valid)
    {
        Assert.Equal(valid, new GetHopeMonitoringQueryValidator().Validate(new GetHopeMonitoringQuery { View = view, Sort = sort }).IsValid);
        Assert.Equal(valid, new CreateMonitoringReportValidator().Validate(new CreateMonitoringReportCommand { View = view, Sort = sort }.ForHope()).IsValid);
    }
}
