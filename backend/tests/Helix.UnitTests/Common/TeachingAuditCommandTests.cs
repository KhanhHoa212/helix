using Helix.Application.Common.Security;
using Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;
using Helix.Application.Features.Assignments.Commands.CreateAssignment;
using Helix.Application.Features.Assignments.Commands.DeleteAssignment;
using Helix.Application.Features.Assignments.Commands.UpdateAssignmentDeadline;
using Helix.Application.Features.Grades.Commands.GradeSubmission;
using Helix.Application.Features.Grades.Commands.ReturnGrade;
using Helix.Application.Features.Materials.Commands.DeleteMaterial;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Common;

/// <summary>
/// Teaching operations an Admin must be able to trace. Rows about assignments and grades
/// use the class as entity (handlers enrich the id) so the audit page can link to it.
/// </summary>
public class TeachingAuditCommandTests
{
    private static readonly DateTimeOffset At = new(2026, 11, 1, 0, 0, 0, TimeSpan.Zero);

    public static TheoryData<IAuditableCommand, string, string, string?> Commands => new()
    {
        { new GradeSubmissionCommand(5, 8.5m, "Good", null, At), "Grade.Graded", "Class", null },
        { new ReturnGradeCommand(5, At), "Grade.Returned", "Class", null },
        { new ChangeAssignmentStatusCommand(7, AssignmentStatus.Published, At), "Assignment.StatusChanged", "Class", null },
        { new UpdateAssignmentDeadlineCommand(7, At.AddDays(3), At), "Assignment.DeadlineChanged", "Class", null },
        { new DeleteAssignmentCommand(7, At), "Assignment.Deleted", "Class", null },
        { new DeleteMaterialCommand(9), "Material.Deleted", "Material", "9" },
    };

    [Theory]
    [MemberData(nameof(Commands))]
    public void Command_IsAuditableWithLinkableEntity(
        IAuditableCommand command, string action, string entityType, string? entityId)
    {
        Assert.Equal(action, command.AuditAction);
        Assert.Equal(entityType, command.AuditEntityType);
        Assert.Equal(entityId, command.AuditEntityId);
    }

    [Fact]
    public void CreateAssignment_RecordsClassAndSafeMetadataOnly()
    {
        var command = new CreateAssignmentCommand(
            21, "Unit 3 essay", "Long private instructions", 1, At.AddDays(7), 10m,
            false, 0m, false, 0, 1);

        Assert.Equal("Assignment.Created", command.AuditAction);
        Assert.Equal("21", command.AuditEntityId);
        Assert.Contains("Unit 3 essay", command.AuditDetails);
        Assert.DoesNotContain("private instructions", command.AuditDetails);
    }

    [Fact]
    public void GradeSubmission_DoesNotPutWrittenFeedbackInStaticDetails()
    {
        IAuditableCommand command = new GradeSubmissionCommand(5, 8.5m, "Confidential feedback", "Typo fix", At);

        // The handler adds score and reason; the command itself never copies the feedback text.
        Assert.Null(command.AuditDetails);
    }
}
