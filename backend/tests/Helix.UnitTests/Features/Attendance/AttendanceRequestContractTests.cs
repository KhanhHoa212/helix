using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.API.Controllers;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Attendance;

public class AttendanceRequestContractTests
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"note\":\"No attendance decision supplied\"}")]
    public void RecordRequest_MissingStatus_DoesNotDefaultToPresent(string json)
    {
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<RecordAttendanceRequest>(json, Options));
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"expectedUpdatedAt\":\"2026-10-13T10:00:00Z\"}")]
    public void PolicyRequest_MissingLimit_DoesNotClearExistingPolicy(string json)
    {
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<SetCourseAttendancePolicyRequest>(json, Options));
    }

    [Theory]
    [InlineData("Present", AttendanceStatus.Present)]
    [InlineData("Absent", AttendanceStatus.Absent)]
    public void RecordRequest_ExplicitDecision_AcceptsOptionalNoteAndVersion(string status, AttendanceStatus expected)
    {
        var request = JsonSerializer.Deserialize<RecordAttendanceRequest>($"{{\"status\":\"{status}\"}}", Options)!;
        Assert.Equal(expected, request.Status);
        Assert.Null(request.Note);
        Assert.Null(request.ExpectedUpdatedAt);
    }

    [Fact]
    public void PolicyRequest_ExplicitNull_CanDeliberatelyClearLimit()
    {
        var request = JsonSerializer.Deserialize<SetCourseAttendancePolicyRequest>("{\"maxAbsences\":null}", Options)!;
        Assert.Null(request.MaxAbsences);
        Assert.Null(request.ExpectedUpdatedAt);
    }
}
