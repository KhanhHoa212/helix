using Helix.Application.Common.Security;
using Helix.Application.Features.Classes.Commands.ArchiveClass;
using Helix.Application.Features.Classes.Commands.AssignMentor;
using Helix.Application.Features.Classes.Commands.CreateClass;
using Helix.Application.Features.Classes.Commands.DeleteClass;
using Helix.Application.Features.Classes.Commands.DuplicateClass;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Commands.RemoveMentor;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Courses.Commands.ArchiveCourse;
using Helix.Application.Features.Courses.Commands.CreateCourse;
using Helix.Application.Features.Courses.Commands.DeleteCourse;
using Helix.Application.Features.Courses.Commands.DuplicateCourse;
using Helix.Application.Features.Courses.Commands.RestoreCourse;
using Helix.Application.Features.Courses.Commands.UpdateCourse;
using Helix.Application.Features.Programs.Commands.ArchiveProgram;
using Helix.Application.Features.Programs.Commands.CreateProgram;
using Helix.Application.Features.Programs.Commands.DeleteProgram;
using Helix.Application.Features.Programs.Commands.DuplicateProgram;
using Helix.Application.Features.Programs.Commands.RestoreProgram;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Application.Features.Sessions.Commands.CreateSession;
using Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;
using Helix.Domain.Enums;
using Xunit;

namespace Helix.UnitTests.Common;

public class AcademicAuditCommandTests
{
    public static TheoryData<IAuditableCommand, string, string, string?, bool> AcademicCommandsData =>
        new()
        {
            // Programs
            {
                new CreateProgramCommand("English 1", "Sensitive description", null, null, "https://hope.link"),
                "Program.Created",
                "Program",
                null,
                false
            },
            {
                new UpdateProgramCommand(10, "English 1", "Sensitive description", ProgramStatus.Active, null, null, null),
                "Program.Updated",
                "Program",
                "10",
                true
            },
            {
                new ArchiveProgramCommand(10),
                "Program.Archived",
                "Program",
                "10",
                true
            },
            {
                new RestoreProgramCommand(10),
                "Program.Restored",
                "Program",
                "10",
                true
            },
            {
                new DeleteProgramCommand(10),
                "Program.Deleted",
                "Program",
                "10",
                true
            },
            {
                new DuplicateProgramCommand(10, "English 2", true, true, true, true, true),
                "Program.Duplicated",
                "Program",
                "10",
                true
            },

            // Courses
            {
                new CreateCourseCommand(10, "Elementary", CourseLevel.Beginner, "Goal secret", "Desc secret"),
                "Course.Created",
                "Course",
                null,
                false
            },
            {
                new UpdateCourseCommand(20, "Elementary", CourseLevel.Beginner, "Goal secret", "Desc secret"),
                "Course.Updated",
                "Course",
                "20",
                true
            },
            {
                new ArchiveCourseCommand(20),
                "Course.Archived",
                "Course",
                "20",
                true
            },
            {
                new RestoreCourseCommand(20),
                "Course.Restored",
                "Course",
                "20",
                true
            },
            {
                new DeleteCourseCommand(20),
                "Course.Deleted",
                "Course",
                "20",
                true
            },
            {
                new DuplicateCourseCommand(20, 10, "Elementary 2", true, true, true, true),
                "Course.Duplicated",
                "Course",
                "20",
                true
            },

            // Classes
            {
                new CreateClassCommand(20, "Class 1A", 30, null, null, null, 50, null),
                "Class.Created",
                "Class",
                null,
                false
            },
            {
                new UpdateClassCommand(30, "Class 1A", 30, ClassStatus.InProgress, null, null, null, 50, null),
                "Class.Updated",
                "Class",
                "30",
                true
            },
            {
                new ArchiveClassCommand(30),
                "Class.Archived",
                "Class",
                "30",
                true
            },
            {
                new DeleteClassCommand(30),
                "Class.Deleted",
                "Class",
                "30",
                true
            },
            {
                new DuplicateClassCommand(30, 20, "Class 1B", true, true, true),
                "Class.Duplicated",
                "Class",
                "30",
                true
            },
            {
                new AssignMentorToClassCommand(30, 50),
                "Class.MentorAssigned",
                "Class",
                "30",
                true
            },
            {
                new RemoveMentorFromClassCommand(30),
                "Class.MentorRemoved",
                "Class",
                "30",
                true
            },
            {
                new GenerateSessionsCommand(30),
                "Class.SessionsGenerated",
                "Class",
                "30",
                true
            },
            {
                new RebuildSessionsCommand(30, DateTimeOffset.UtcNow, null, null),
                "Class.TimetableRebuilt",
                "Class",
                "30",
                true
            },

            // Sessions
            {
                new CreateSessionCommand(30, 50, new DateOnly(2026, 11, 20), new TimeOnly(8, 0), new TimeOnly(9, 30), "https://meet.link", "Confidential notes"),
                "Session.Created",
                "Session",
                null,
                false
            },
            {
                new UpdateSessionScheduleCommand(40, 50, new DateOnly(2026, 11, 21), new TimeOnly(9, 0), new TimeOnly(10, 30), "https://meet.link", DateTimeOffset.UtcNow),
                "Session.Rescheduled",
                "Session",
                "40",
                true
            }
        };

    [Theory]
    [MemberData(nameof(AcademicCommandsData))]
    public void AcademicCommand_ImplementsIAuditableCommand_WithValidContract(
        IAuditableCommand command,
        string expectedAction,
        string expectedEntityType,
        string? expectedEntityId,
        bool requiresStaticEntityId)
    {
        // Assert
        Assert.NotNull(command);
        Assert.Equal(expectedAction, command.AuditAction);
        Assert.Equal(expectedEntityType, command.AuditEntityType);

        if (requiresStaticEntityId)
        {
            Assert.Equal(expectedEntityId, command.AuditEntityId);
        }
        else
        {
            Assert.Null(command.AuditEntityId); // Enriched dynamically in handler after save
        }

        if (command.AuditDetails is not null)
        {
            Assert.True(command.AuditDetails.Length <= 1000, "Audit details should not exceed 1000 characters.");
            Assert.DoesNotContain("Sensitive description", command.AuditDetails);
            Assert.DoesNotContain("Goal secret", command.AuditDetails);
            Assert.DoesNotContain("Desc secret", command.AuditDetails);
            Assert.DoesNotContain("Confidential notes", command.AuditDetails);
        }
    }
}
