using System.Security.Claims;
using System.Text.Json;
using Helix.API.Extensions;
using Helix.Application.Features.DolphinPond.Commands.AdoptDolphin;
using Helix.Application.Features.DolphinPond.Commands.BuyPondItem;
using Helix.Application.Features.DolphinPond.Commands.EquipPondItem;
using Helix.Application.Features.DolphinPond.Commands.FeedDolphin;
using Helix.Application.Features.DolphinPond.Commands.UpgradeDolphin;
using Microsoft.AspNetCore.Http;

namespace Helix.UnitTests.Features.DolphinPond;

public class PondSecurityTests
{
    [Fact]
    public void RequestBodies_RejectForgedOwnershipCurrencyGrowthAndUpgradeResults()
    {
        var requests = new (Type Type, string Payload)[]
        {
            (typeof(AdoptDolphinCommand), """{"species":"orca","name":"Phin","coinBalance":999999,"studentId":9}"""),
            (typeof(BuyPondItemCommand), """{"itemKey":"sea_pearl","quantity":1,"price":0}"""),
            (typeof(FeedDolphinCommand), """{"itemKey":"fish_snack","growthGrams":200000}"""),
            (typeof(EquipPondItemCommand), """{"category":"skin","itemKey":"golden","dolphinId":9}"""),
            (typeof(UpgradeDolphinCommand), """{"requestId":"a8b24818-c907-4536-b51d-e48e7f73d2ff","expectedLevel":1,"success":true}"""),
        };
        foreach (var request in requests)
            Assert.Throws<JsonException>(() => JsonSerializer.Deserialize(request.Payload, request.Type, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
    }

    [Fact]
    public void PondWriteLimit_RejectsFloodsAndKeepsSchoolmatesOnSeparateBudgets()
    {
        var first = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "7")], "Test")) };
        var second = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "8")], "Test")) };
        var a = RateLimitingExtensions.CreatePondPartition(first);
        var b = RateLimitingExtensions.CreatePondPartition(second);
        Assert.NotEqual(a.PartitionKey, b.PartitionKey);
        using var limiter = a.Factory(a.PartitionKey);
        using var permits = limiter.AttemptAcquire(120);
        Assert.True(permits.IsAcquired);
        using var extra = limiter.AttemptAcquire();
        Assert.False(extra.IsAcquired);
        using var separate = b.Factory(b.PartitionKey);
        using var schoolmate = separate.AttemptAcquire();
        Assert.True(schoolmate.IsAcquired);
    }
}
