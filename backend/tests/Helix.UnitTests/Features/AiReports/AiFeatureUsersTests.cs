using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiReports;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AiReports;

public class AiFeatureUsersTests
{
    private static GetAiFeatureUsersQueryHandler Handler(AiReportTestContext t) => new(t.Db, t.CurrentUser, t.Clock);

    [Fact]
    public async Task Handle_NonAdmin_ThrowsForbidden()
    {
        var t = new AiReportTestContext(UserRole.Student);

        await Assert.ThrowsAsync<ForbiddenAccessException>(
            () => Handler(t).Handle(new GetAiFeatureUsersQuery(AiFeature.PracticeConversation), default));
    }

    [Fact]
    public async Task Handle_OrdersByOperationsThenUserId_AndPages()
    {
        var t = new AiReportTestContext();
        t.AddUser(100, "A");
        t.AddUser(101, "B");
        t.AddUser(102, "C");
        t.AddUser(103, "D");
        for (var i = 0; i < 3; i++) t.Add(userId: 102);
        t.Add(userId: 101);
        t.Add(userId: 100);
        t.Add(userId: 103, outcome: AiUsageOutcome.Failed, input: 1, output: 1, thinking: 1);
        t.Add(AiFeature.ListeningQuiz, userId: 103);
        t.Add(userId: null);
        var query = new GetAiFeatureUsersQuery(AiFeature.PracticeConversation, 30, 1, 2);

        var first = await Handler(t).Handle(query, default);
        var second = await Handler(t).Handle(query with { PageNumber = 2 }, default);

        Assert.Equal(4, first.TotalCount);
        Assert.Equal([102L, 100L], first.Items.Select(i => i.UserId));
        Assert.Equal([101L, 103L], second.Items.Select(i => i.UserId));
        Assert.Equal(2, first.TotalPages);
        var top = first.Items[0];
        Assert.Equal("C", top.FullName);
        Assert.Equal("u102@x.test", top.Email);
        Assert.Equal(UserRole.Student, top.Role);
        Assert.Equal(3, top.Operations);
        Assert.Equal(48, top.Tokens);
        var failed = second.Items[1];
        Assert.Equal(1, failed.Failed);
        Assert.Equal(3, failed.Tokens);
    }

    [Fact]
    public async Task Handle_ExcludesBackgroundRows()
    {
        var t = new AiReportTestContext();
        t.Add(userId: null);
        t.Add(userId: null);

        var page = await Handler(t).Handle(new GetAiFeatureUsersQuery(AiFeature.PracticeConversation), default);

        Assert.Empty(page.Items);
        Assert.Equal(0, page.TotalCount);
    }

    [Fact]
    public async Task Handle_OnlyTheRequestedPeriod()
    {
        var t = new AiReportTestContext();
        t.AddUser(100, "A");
        t.Add(userId: 100, day: AiReportTestContext.Today.AddDays(-8));

        var page = await Handler(t).Handle(new GetAiFeatureUsersQuery(AiFeature.PracticeConversation, 7), default);

        Assert.Empty(page.Items);
    }
}
