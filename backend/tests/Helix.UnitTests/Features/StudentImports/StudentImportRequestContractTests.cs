using System.Text.Json;
using Helix.API.Controllers;

namespace Helix.UnitTests.Features.StudentImports;

/// <summary>
/// The JSON bodies below are the shapes the frontend posts (see
/// frontend/src/features/student-imports/types ReviewImportBatchInput).
/// A renamed field here breaks the coordinator review screen with a 400.
/// </summary>
public class StudentImportRequestContractTests
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    [Fact]
    public void ReviewRequest_FrontendBody_BindsRowDecisions()
    {
        const string body = """
            {
              "expectedUpdatedAt": "2026-11-15T09:40:00Z",
              "rowDecisions": [
                { "rowId": 41, "accept": true, "updateName": false, "updatePhone": true },
                { "rowId": 42, "accept": false, "rejectionReason": "Duplicate student" }
              ],
              "defaultRejectionReason": null
            }
            """;

        var request = JsonSerializer.Deserialize<ReviewStudentImportRequest>(body, Options)!;

        Assert.Equal(2, request.RowDecisions.Count);
        Assert.True(request.RowDecisions[0].Accept);
        Assert.True(request.RowDecisions[0].UpdatePhone);
        Assert.False(request.RowDecisions[1].Accept);
        Assert.Equal("Duplicate student", request.RowDecisions[1].RejectionReason);
        Assert.Null(request.DefaultRejectionReason);
    }

    [Fact]
    public void CancelRequest_FrontendBody_BindsExpectedUpdatedAt()
    {
        var request = JsonSerializer.Deserialize<CancelStudentImportRequest>(
            """{ "expectedUpdatedAt": "2026-11-15T09:40:00Z" }""", Options)!;

        Assert.Equal(new DateTimeOffset(2026, 11, 15, 9, 40, 0, TimeSpan.Zero), request.ExpectedUpdatedAt);
    }
}
