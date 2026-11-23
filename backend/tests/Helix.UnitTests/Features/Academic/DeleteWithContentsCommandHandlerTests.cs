using System.Reflection;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Academic.Deletion;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Academic;

using Program = Helix.Domain.Entities.Program;

/// <summary>
/// Deleting a program, a course or a class together with its contents. The deletion itself is set-based SQL and is proved on
/// a real PostgreSQL database (NativeAcademicDeletionAcceptance); these cover the refusals that must never reach the database,
/// the preview numbers, and who may call it.
/// </summary>
public class DeleteWithContentsCommandHandlerTests
{
    // 2026-11-23 05:00 UTC is 12:00 on the Vietnam wall clock the session dates are stored in.
    private static readonly DateTime Now = new(2026, 11, 23, 5, 0, 0, DateTimeKind.Utc);
    private static readonly DateOnly Today = new(2026, 11, 23);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<IDateTimeService> _clock = new();

    public DeleteWithContentsCommandHandlerTests() => _clock.SetupGet(c => c.UtcNow).Returns(Now);

    // Program 7 > course 5 > classes 6 and 8. Assignment 9 belongs to class 6, assignment 10 to class 8.
    private void Configure(bool exists = true, params AssignmentExercise[] exercises)
    {
        _context.SetupGet(c => c.Programs).Returns((exists ? [new Program { Id = 7, Name = "Program to delete" }] : new List<Program>()).BuildMockDbSet().Object);
        _context.SetupGet(c => c.Courses).Returns((exists ? [new Course { Id = 5, ProgramId = 7, Name = "Course to delete" }] : new List<Course>()).BuildMockDbSet().Object);
        _context.SetupGet(c => c.Classes).Returns((exists
            ? [new Class { Id = 6, CourseId = 5, Name = "Class to delete" }, new Class { Id = 8, CourseId = 5, Name = "Sibling class" }]
            : new List<Class>()).BuildMockDbSet().Object);
        _context.SetupGet(c => c.Assignments).Returns(new List<Assignment> { new() { Id = 9, ClassId = 6 }, new() { Id = 10, ClassId = 8 } }.BuildMockDbSet().Object);
        _context.SetupGet(c => c.AssignmentExercises).Returns(exercises.ToList().BuildMockDbSet().Object);
    }

    private DeleteWithContentsCommandHandler Handler() => new(_context.Object, _clock.Object);

    private void VerifyNothingWasDeleted()
    {
        _context.Verify(c => c.ExecuteAcademicDeletionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    public static TheoryData<AcademicDeletionKind, long, string> Roots => new()
    {
        { AcademicDeletionKind.Program, 7, "Program to delete" },
        { AcademicDeletionKind.Course, 5, "Course to delete" },
        { AcademicDeletionKind.Class, 6, "Class to delete" },
    };

    [Theory]
    [MemberData(nameof(Roots))]
    public async Task Handle_WhenTheRecordDoesNotExist_ThrowsNotFound(AcademicDeletionKind kind, long id, string name)
    {
        Configure(exists: false);

        await Assert.ThrowsAsync<NotFoundException>(() => Handler().Handle(new(kind, id, name), default));

        VerifyNothingWasDeleted();
    }

    [Theory]
    [InlineData(AcademicDeletionKind.Program, 7, "program to delete")]
    [InlineData(AcademicDeletionKind.Program, 7, "Program to delete.")]
    [InlineData(AcademicDeletionKind.Course, 5, "Course  to delete")]
    [InlineData(AcademicDeletionKind.Course, 5, "course to delete")]
    [InlineData(AcademicDeletionKind.Class, 6, "Class to delete ?")]
    [InlineData(AcademicDeletionKind.Class, 6, " ")]
    // The name of another kind of record is not the name of this one.
    [InlineData(AcademicDeletionKind.Class, 6, "Course to delete")]
    public async Task Handle_WhenTheTypedNameIsNotTheName_RefusesWithItsOwnCode(AcademicDeletionKind kind, long id, string typed)
    {
        Configure();

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler().Handle(new(kind, id, typed), default));

        Assert.Equal(AcademicDeletionConflictCodes.ConfirmationMismatch, error.Code);
        VerifyNothingWasDeleted();
    }

    [Theory]
    [MemberData(nameof(Roots))]
    public async Task Handle_WhenAnAssignmentFileInTheScopeIsBeingConverted_RefusesBeforeDeleting(AcademicDeletionKind kind, long id, string name)
    {
        Configure(true, new AssignmentExercise { AssignmentId = 9, Status = "processing" });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler().Handle(new(kind, id, name), default));

        Assert.Equal(AcademicDeletionConflictCodes.ExerciseProcessing, error.Code);
        VerifyNothingWasDeleted();
    }

    [Theory]
    [InlineData(AcademicDeletionKind.Program, 7, "Program to delete")]
    [InlineData(AcademicDeletionKind.Course, 5, "Course to delete")]
    public async Task Handle_WhenASiblingClassFileIsConverting_StillRefusesForTheRecordThatContainsIt(AcademicDeletionKind kind, long id, string name)
    {
        Configure(true, new AssignmentExercise { AssignmentId = 10, Status = "processing" });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler().Handle(new(kind, id, name), default));

        Assert.Equal(AcademicDeletionConflictCodes.ExerciseProcessing, error.Code);
    }

    [Fact]
    public async Task Handle_WhenOnlyASiblingClassFileIsConverting_DoesNotRefuseTheOtherClass()
    {
        Configure(true, new AssignmentExercise { AssignmentId = 10, Status = "processing" });

        // Past the refusals it enters the transaction, which this mock does not run.
        await Handler().Handle(new(AcademicDeletionKind.Class, 6, "  Class to delete "), default);

        _context.Verify(c => c.ExecuteAcademicDeletionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenTheFileOfAnotherRecordIsConverting_DoesNotRefuse()
    {
        Configure(true, new AssignmentExercise { AssignmentId = 1234, Status = "processing" });

        await Handler().Handle(new(AcademicDeletionKind.Program, 7, "Program to delete"), default);

        _context.Verify(c => c.ExecuteAcademicDeletionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(AcademicDeletionKind.Program, "Program.DeletedWithContents", "Program")]
    [InlineData(AcademicDeletionKind.Course, "Course.DeletedWithContents", "Course")]
    [InlineData(AcademicDeletionKind.Class, "Class.DeletedWithContents", "Class")]
    public void Command_IsAuditedUnderItsOwnAction(AcademicDeletionKind kind, string action, string entityType)
    {
        var command = new DeleteWithContentsCommand(kind, 3, "x");

        Assert.Equal(action, command.AuditAction);
        Assert.Equal(entityType, command.AuditEntityType);
        Assert.Equal("3", command.AuditEntityId);
    }

    [Theory]
    [InlineData(AcademicDeletionKind.Class, 0, "Name", false)]
    [InlineData(AcademicDeletionKind.Class, 7, "", false)]
    [InlineData(AcademicDeletionKind.Course, 7, "   ", false)]
    [InlineData(AcademicDeletionKind.Course, 7, "Name", true)]
    [InlineData(AcademicDeletionKind.Program, 7, "Name", true)]
    [InlineData((AcademicDeletionKind)99, 7, "Name", false)]
    public void Command_Validation_NeedsARecordAndATypedName(AcademicDeletionKind kind, long id, string name, bool valid) =>
        Assert.Equal(valid, new DeleteWithContentsCommandValidator().Validate(new DeleteWithContentsCommand(kind, id, name)).IsValid);

    [Fact]
    public void Command_Validation_RefusesATypedNameOverTwoHundredCharacters() =>
        Assert.False(new DeleteWithContentsCommandValidator()
            .Validate(new DeleteWithContentsCommand(AcademicDeletionKind.Class, 1, new string('a', 201))).IsValid);

    [Theory]
    [MemberData(nameof(Roots))]
    public async Task Impact_WhenTheRecordDoesNotExist_ThrowsNotFound(AcademicDeletionKind kind, long id, string _)
    {
        Configure(exists: false);
        ConfigureEmptyContents();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetDeletionImpactQueryHandler(_context.Object, _clock.Object).Handle(new(kind, id), default));
    }

    [Fact]
    public async Task Impact_ForACourse_CountsOnlyWhatIsStillRunning()
    {
        Configure();
        ConfigureEmptyContents(
            classes: null,
            sessions:
            [
                new Session { Id = 1, ClassId = 6, SessionDate = Today, StartTime = new(11, 0), EndTime = new(11, 30) },     // ended an hour ago
                new Session { Id = 2, ClassId = 6, SessionDate = Today, StartTime = new(13, 0), EndTime = new(14, 0) },     // still ahead today
                new Session { Id = 3, ClassId = 6, SessionDate = Today.AddDays(1), Status = SessionStatus.Cancelled },       // cancelled
                new Session { Id = 4, ClassId = 8, SessionDate = Today.AddDays(1), EndTime = new(10, 0) },                   // tomorrow
                new Session { Id = 5, ClassId = 6, SessionDate = Today.AddDays(-1), EndTime = new(10, 0) },                  // yesterday
            ],
            enrollments:
            [
                new Enrollment { Id = 1, ClassId = 6, StudentId = 1 },                                         // active, running class
                new Enrollment { Id = 2, ClassId = 6, StudentId = 2, Status = EnrollmentStatus.Dropped },      // not active
                new Enrollment { Id = 3, ClassId = 8, StudentId = 3 },                                         // active, but the class is over
            ]);
        _context.SetupGet(c => c.Classes).Returns(new List<Class>
        {
            new() { Id = 6, CourseId = 5, Name = "Class to delete", Status = ClassStatus.InProgress },
            new() { Id = 8, CourseId = 5, Name = "Sibling class", Status = ClassStatus.Completed },
        }.BuildMockDbSet().Object);

        var impact = await new GetDeletionImpactQueryHandler(_context.Object, _clock.Object)
            .Handle(new(AcademicDeletionKind.Course, 5), default);

        Assert.Equal(AcademicDeletionKind.Course, impact.Kind);
        Assert.Equal("Course to delete", impact.Name);
        Assert.Equal(1, impact.Courses);
        Assert.Equal(2, impact.Classes);
        Assert.Equal(1, impact.OperationalClasses);
        Assert.Equal(2, impact.UpcomingSessions);
        Assert.Equal(1, impact.ActiveEnrollments);
        Assert.Equal(3, impact.EnrolledStudents);
        Assert.Equal(5, impact.Sessions);
    }

    [Fact]
    public async Task Impact_ForAClass_CountsNeitherCoursesNorTheSiblingClass()
    {
        Configure();
        ConfigureEmptyContents(sessions:
        [
            new Session { Id = 1, ClassId = 6, SessionDate = Today.AddDays(2), EndTime = new(10, 0) },
            new Session { Id = 2, ClassId = 8, SessionDate = Today.AddDays(2), EndTime = new(10, 0) },
        ]);

        var impact = await new GetDeletionImpactQueryHandler(_context.Object, _clock.Object)
            .Handle(new(AcademicDeletionKind.Class, 6), default);

        Assert.Equal(0, impact.Courses);
        Assert.Equal(1, impact.Classes);
        Assert.Equal(1, impact.Sessions);
        Assert.Equal(1, impact.UpcomingSessions);
    }

    private void ConfigureEmptyContents(List<Class>? classes = null, List<Session>? sessions = null, List<Enrollment>? enrollments = null)
    {
        _context.SetupGet(c => c.Sessions).Returns((sessions ?? []).BuildMockDbSet().Object);
        _context.SetupGet(c => c.Enrollments).Returns((enrollments ?? []).BuildMockDbSet().Object);
        _context.SetupGet(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>().BuildMockDbSet().Object);
        _context.SetupGet(c => c.Submissions).Returns(new List<Submission>().BuildMockDbSet().Object);
        _context.SetupGet(c => c.Assessments).Returns(new List<Assessment>().BuildMockDbSet().Object);
        _context.SetupGet(c => c.QuestionBanks).Returns(new List<QuestionBank>().BuildMockDbSet().Object);
        _context.SetupGet(c => c.Materials).Returns(new List<Material>().BuildMockDbSet().Object);
        if (classes is not null) _context.SetupGet(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
    }

    [Theory]
    [InlineData(typeof(ProgramsController), nameof(ProgramsController.DeleteProgramWithContents))]
    [InlineData(typeof(ProgramsController), nameof(ProgramsController.GetProgramDeletionImpact))]
    [InlineData(typeof(CoursesController), nameof(CoursesController.DeleteCourseWithContents))]
    [InlineData(typeof(CoursesController), nameof(CoursesController.GetCourseDeletionImpact))]
    [InlineData(typeof(ClassesController), nameof(ClassesController.DeleteClassWithContents))]
    [InlineData(typeof(ClassesController), nameof(ClassesController.GetClassDeletionImpact))]
    public void Endpoint_IsOpenToAdminAndCoordinatorOnly(Type controller, string method)
    {
        var action = controller.GetMethod(method, BindingFlags.Public | BindingFlags.Instance)!;

        var authorize = Assert.Single(action.GetCustomAttributes<AuthorizeAttribute>());

        Assert.Equal($"{Roles.Admin},{Roles.Coordinator}", authorize.Roles);
        Assert.Null(authorize.Policy);
    }

    [Theory]
    [InlineData(typeof(ProgramsController), nameof(ProgramsController.DeleteProgramWithContents))]
    [InlineData(typeof(CoursesController), nameof(CoursesController.DeleteCourseWithContents))]
    [InlineData(typeof(ClassesController), nameof(ClassesController.DeleteClassWithContents))]
    public void TheDeleteEndpoint_IsAPost_SoTheAdminOnlyDeleteOfUnusedRecordsStaysTheOnlyHttpDelete(Type controller, string method)
    {
        var action = controller.GetMethod(method)!;

        Assert.NotNull(action.GetCustomAttribute<HttpPostAttribute>());
        Assert.Null(action.GetCustomAttribute<HttpDeleteAttribute>());
    }
}
