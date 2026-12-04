using Helix.Application.Features.AiReports;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AiReports;

public class AiReportValidatorTests
{
    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(365, true)]
    [InlineData(366, false)]
    public void Days_AcceptsOneToThreeHundredSixtyFive(int days, bool valid)
    {
        Assert.Equal(valid, new GetAiReportOverviewQueryValidator().Validate(new GetAiReportOverviewQuery(days)).IsValid);
        Assert.Equal(valid, new GetAiFeatureReportQueryValidator().Validate(new GetAiFeatureReportQuery(AiFeature.ListeningQuiz, days)).IsValid);
        Assert.Equal(valid, new GetAiFeatureUsersQueryValidator().Validate(new GetAiFeatureUsersQuery(AiFeature.ListeningQuiz, days)).IsValid);
    }

    [Theory]
    [InlineData(0, 10, false)]
    [InlineData(1, 0, false)]
    [InlineData(1, 100, true)]
    [InlineData(1, 101, false)]
    [InlineData(int.MaxValue, 100, false)]
    public void Paging_IsBounded(int pageNumber, int pageSize, bool valid) =>
        Assert.Equal(valid, new GetAiFeatureUsersQueryValidator()
            .Validate(new GetAiFeatureUsersQuery(AiFeature.ListeningQuiz, 30, pageNumber, pageSize)).IsValid);

    [Fact]
    public void UndefinedFeature_IsInvalid()
    {
        Assert.False(new GetAiFeatureReportQueryValidator().Validate(new GetAiFeatureReportQuery((AiFeature)99)).IsValid);
        Assert.False(new GetAiFeatureUsersQueryValidator().Validate(new GetAiFeatureUsersQuery((AiFeature)99)).IsValid);
    }

    [Fact]
    public void Period_IsLastDaysIncludingTodayAndThePriorWindow()
    {
        var period = AiReportPeriod.For(AiReportTestContext.Now, 7);

        Assert.Equal(new DateOnly(2026, 12, 4), period.To);
        Assert.Equal(new DateOnly(2026, 11, 28), period.From);
        Assert.Equal(new DateOnly(2026, 11, 21), period.PreviousFrom);
        Assert.Equal(new DateOnly(2026, 11, 27), period.PreviousTo);
        // 20:00 UTC on 3 Dec is already 4 Dec in Vietnam.
        Assert.Equal(new DateOnly(2026, 12, 4), AiReportPeriod.For(new DateTime(2026, 12, 3, 20, 0, 0, DateTimeKind.Utc), 1).To);
    }
}
