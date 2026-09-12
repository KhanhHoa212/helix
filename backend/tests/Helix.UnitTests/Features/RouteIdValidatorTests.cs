using Helix.Application.Features.Assignments.Queries.GetAssignmentAttachmentAccess;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAttachments;
using Helix.Application.Features.Grades.Queries.GetGradeHistory;
using Helix.Application.Features.Materials.Commands.DetachSessionMaterial;
using Helix.Application.Features.Materials.Queries.GetSessionMaterials;

namespace Helix.UnitTests.Features;

public class RouteIdValidatorTests
{
    [Fact]
    public void DetachSessionMaterial_WithNonPositiveIds_FailsValidation()
    {
        var result = new DetachSessionMaterialCommandValidator()
            .Validate(new DetachSessionMaterialCommand(0, 0));

        Assert.Contains(result.Errors, error => error.PropertyName == "SessionId");
        Assert.Contains(result.Errors, error => error.PropertyName == "MaterialId");
    }

    [Fact]
    public void GetSessionMaterials_WithNonPositiveId_FailsValidation()
    {
        var result = new GetSessionMaterialsQueryValidator()
            .Validate(new GetSessionMaterialsQuery(0));

        Assert.Contains(result.Errors, error => error.PropertyName == "SessionId");
    }

    [Fact]
    public void GetAssignmentAttachmentAccess_WithNonPositiveIds_FailsValidation()
    {
        var result = new GetAssignmentAttachmentAccessQueryValidator()
            .Validate(new GetAssignmentAttachmentAccessQuery(0, 0));

        Assert.Contains(result.Errors, error => error.PropertyName == "AssignmentId");
        Assert.Contains(result.Errors, error => error.PropertyName == "AttachmentId");
    }

    [Fact]
    public void GetAssignmentAttachments_WithNonPositiveId_FailsValidation()
    {
        var result = new GetAssignmentAttachmentsQueryValidator()
            .Validate(new GetAssignmentAttachmentsQuery(0));

        Assert.Contains(result.Errors, error => error.PropertyName == "AssignmentId");
    }

    [Fact]
    public void GetGradeHistory_WithNonPositiveId_FailsValidation()
    {
        var result = new GetGradeHistoryQueryValidator()
            .Validate(new GetGradeHistoryQuery(0));

        Assert.Contains(result.Errors, error => error.PropertyName == "SubmissionId");
    }
}
