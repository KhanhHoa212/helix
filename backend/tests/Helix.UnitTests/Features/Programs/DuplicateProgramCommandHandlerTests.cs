using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Programs.Commands.DuplicateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class DuplicateProgramCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IFileStorageService> _storageMock = new();
    private Program? _addedProgram;

    [Fact]
    public async Task Handle_WhenOnlyProgramIsRequested_CopiesSafeMetadataAndResetsLifecycle()
    {
        var source = CreateSourceProgram();
        source.Status = ProgramStatus.Archived;
        ConfigureContext([source], [new User { Id = 77, FullName = "Current coordinator", Role = UserRole.Coordinator }]);
        _currentUserMock.Setup(service => service.UserId).Returns("77");
        Program? addedProgram = null;
        _contextMock.Setup(context => context.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(program =>
            {
                _addedProgram = program;
                program.Id = 99;
                addedProgram = program;
            });

        var result = await CreateHandler().Handle(
            new DuplicateProgramCommand(source.Id, "  New program  ", false, false, false, false, false),
            CancellationToken.None);

        Assert.NotNull(addedProgram);
        Assert.Equal(99, result.CreatedProgramId);
        Assert.Equal("New program", result.CreatedName);
        Assert.Equal(source.Description, addedProgram.Description);
        Assert.Equal(ProgramStatus.Draft, addedProgram.Status);
        Assert.Equal(77, addedProgram.CoordinatorId);
        Assert.Null(addedProgram.StartDate);
        Assert.Null(addedProgram.EndDate);
        Assert.Null(addedProgram.HopeSchoolLink);
        Assert.Empty(addedProgram.Courses);
        Assert.Equal(0, result.CoursesCreatedCount);
        Assert.Equal(0, result.ClassesCreatedCount);
        Assert.Equal(0, result.WeeklySchedulesCopiedCount);
        Assert.Equal(0, result.AssignmentsCopiedCount);
        Assert.Equal(0, result.MaterialsCopiedCount);
        _contextMock.Verify(
            context => context.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [Fact]
    public async Task Handle_WhenHierarchyIsRequested_CopiesCoursesAndSafeClassTemplates()
    {
        var source = CreateSourceProgram();
        ConfigureContext([source], []);
        ConfigureGeneratedIds();

        var result = await CreateHandler().Handle(
            new DuplicateProgramCommand(source.Id, "Program template", true, true, true, false, false),
            CancellationToken.None);

        Assert.Equal(2, result.CoursesCreatedCount);
        Assert.Equal(2, result.ClassesCreatedCount);
        Assert.Equal(1, result.WeeklySchedulesCopiedCount);
        var duplicatedProgram = GetAddedProgram();
        var duplicatedCourse = duplicatedProgram.Courses.Single(course => course.Name == "Course A");
        Assert.Equal(CourseStatus.Active, duplicatedCourse.Status);
        Assert.Equal(source.Courses.First().Level, duplicatedCourse.Level);

        var duplicatedClass = duplicatedCourse.Classes.Single();
        Assert.Equal(ClassStatus.Upcoming, duplicatedClass.Status);
        Assert.Equal((short)30, duplicatedClass.Capacity);
        Assert.Null(duplicatedClass.MentorId);
        Assert.Null(duplicatedClass.StartDate);
        Assert.Null(duplicatedClass.EndDate);
        Assert.Equal(2, duplicatedClass.ScheduleSlots?.Count);
        Assert.Equal("T2 (18:00 - 19:30), T4 (19:00 - 20:30)", duplicatedClass.SchedulePattern);
        Assert.Empty(duplicatedClass.Sessions);
        Assert.Empty(duplicatedClass.Enrollments);
        Assert.Empty(duplicatedClass.Assignments);
        Assert.Empty(duplicatedClass.Materials);
    }

    [Fact]
    public async Task Handle_WhenClassContentIsRequested_CopiesDraftAssignmentsAndMaterials()
    {
        var source = CreateSourceProgram();
        var sourceClass = source.Courses.First().Classes.Single();
        sourceClass.Assignments =
        [
            new Assignment
            {
                Id = 301,
                ClassId = sourceClass.Id,
                Title = "Vocabulary review",
                SkillAreaId = 3,
                Deadline = new DateTimeOffset(2026, 10, 5, 12, 0, 0, TimeSpan.Zero),
                Status = AssignmentStatus.Published,
                CreatedBy = 7,
                Attachments =
                [
                    new AssignmentAttachment
                    {
                        FileName = "worksheet.pdf",
                        FileUrl = "assignments/source-worksheet.pdf"
                    }
                ],
                Submissions = [new Submission { Id = 501 }]
            }
        ];
        sourceClass.Materials =
        [
            new Material
            {
                Id = 601,
                Title = "Lesson slides",
                FileType = FileType.Pdf,
                FileUrl = "materials/source-slides.pdf",
                SkillAreaId = 3,
                ClassId = sourceClass.Id,
                UploadedBy = 7
            },
            new Material
            {
                Id = 602,
                Title = "Reference link",
                FileType = FileType.Link,
                FileUrl = "https://example.com/reference",
                SkillAreaId = 3,
                ClassId = sourceClass.Id,
                UploadedBy = 7
            }
        ];
        ConfigureContext([source], []);
        ConfigureGeneratedIds();
        var copiedAssignments = new List<Assignment>();
        var copiedMaterials = new List<Material>();
        _contextMock.Setup(context => context.Assignments.AddRange(It.IsAny<IEnumerable<Assignment>>()))
            .Callback<IEnumerable<Assignment>>(items => copiedAssignments.AddRange(items));
        _contextMock.Setup(context => context.Materials.AddRange(It.IsAny<IEnumerable<Material>>()))
            .Callback<IEnumerable<Material>>(items => copiedMaterials.AddRange(items));
        _storageMock.Setup(storage => storage.CopyFileAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string _, string fileName, CancellationToken _) => $"copies/{fileName}");

        var result = await CreateHandler().Handle(
            new DuplicateProgramCommand(source.Id, "Content copy", true, true, false, true, true),
            CancellationToken.None);

        Assert.Equal(1, result.AssignmentsCopiedCount);
        Assert.Equal(2, result.MaterialsCopiedCount);
        var assignment = Assert.Single(copiedAssignments);
        Assert.Equal(AssignmentStatus.Draft, assignment.Status);
        Assert.Empty(assignment.Submissions);
        Assert.StartsWith("copies/", assignment.Attachments.Single().FileUrl);
        Assert.All(copiedMaterials, material => Assert.Equal(1000, material.ClassId));
        Assert.Equal(
            "https://example.com/reference",
            copiedMaterials.Single(material => material.FileType == FileType.Link).FileUrl);
        _storageMock.Verify(storage => storage.CopyFileAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
        _contextMock.Verify(
            context => context.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WhenSourceDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext([], []);

        await Assert.ThrowsAsync<NotFoundException>(() => CreateHandler().Handle(
            new DuplicateProgramCommand(999, "Missing", false, false, false, false, false),
            CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenSourceClassCapacityIsInvalid_RejectsWholeGraph()
    {
        var source = CreateSourceProgram();
        source.Courses.First().Classes.Single().Capacity = 0;
        ConfigureContext([source], []);

        await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            new DuplicateProgramCommand(source.Id, "Invalid", true, true, false, false, false),
            CancellationToken.None));

        _contextMock.Verify(
            context => context.Programs.Add(It.IsAny<Program>()),
            Times.Never);
        _contextMock.Verify(
            context => context.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Theory]
    [InlineData("review")]
    [InlineData("approved")]
    public async Task Handle_WhenInteractiveContentIsRequested_CopiesExerciseForNewReview(string status)
    {
        var source = CreateSourceProgram();
        var sourceAssignment = source.Courses.First().Classes.Single().Assignments.Single();
        sourceAssignment.Exercise = new AssignmentExercise
        {
            SourceKey = "private/source.docx",
            SourceName = "source.docx",
            Status = status,
            ApprovedBy = 7,
            ApprovedAt = DateTimeOffset.UtcNow,
            QuestionImagesJson = "{\"q1\":\"original-crop.png\"}"
        };
        ConfigureContext([source], []);
        ConfigureGeneratedIds();
        var copied = new List<Assignment>();
        _contextMock.Setup(context => context.Assignments.AddRange(It.IsAny<IEnumerable<Assignment>>()))
            .Callback<IEnumerable<Assignment>>(items => copied.AddRange(items));
        _storageMock.Setup(storage => storage.CopyFileAsync(
                "private/source.docx", "source.docx", It.IsAny<CancellationToken>()))
            .ReturnsAsync("copies/source.docx");

        var result = await CreateHandler().Handle(
            new DuplicateProgramCommand(source.Id, "Interactive copy", true, true, false, true, false),
            CancellationToken.None);

        var assignment = Assert.Single(copied);
        var exercise = Assert.IsType<AssignmentExercise>(assignment.Exercise);
        Assert.Equal(1, result.AssignmentsCopiedCount);
        Assert.Equal(1000, assignment.ClassId);
        Assert.Equal(AssignmentStatus.Draft, assignment.Status);
        Assert.Empty(assignment.Submissions);
        Assert.Equal("copies/source.docx", exercise.SourceKey);
        Assert.Equal("review", exercise.Status);
        Assert.Null(exercise.ApprovedAt);
        Assert.Null(exercise.ApprovedBy);
        Assert.Equal("{}", exercise.QuestionImagesJson);
        Assert.Equal(status, sourceAssignment.Exercise.Status);
    }

    [Theory]
    [InlineData("queued")]
    [InlineData("processing")]
    [InlineData("failed")]
    public async Task Handle_WhenExerciseIsUnfinished_RejectsBeforeTransaction(string status)
    {
        var source = CreateSourceProgram();
        source.Courses.First().Classes.Single().Assignments.Single().Exercise = new AssignmentExercise { Status = status };
        ConfigureContext([source], []);

        await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            new DuplicateProgramCommand(source.Id, "Copy", true, true, false, true, false),
            CancellationToken.None));

        _contextMock.Verify(context => context.ExecuteInTransactionAsync(
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAssignmentsAreNotRequested_DoesNotCopyOrBlockUnfinishedExercises()
    {
        var source = CreateSourceProgram();
        source.Courses.First().Classes.Single().Assignments.Single().Exercise = new AssignmentExercise { Status = "processing" };
        ConfigureContext([source], []);
        ConfigureGeneratedIds();

        var result = await CreateHandler().Handle(
            new DuplicateProgramCommand(source.Id, "Configuration only", true, true, false, false, false),
            CancellationToken.None);

        Assert.Equal(0, result.AssignmentsCopiedCount);
        _storageMock.Verify(storage => storage.CopyFileAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private void ConfigureContext(List<Program> programs, List<User> users)
    {
        _contextMock.Setup(context => context.Programs).Returns(programs.BuildMockDbSet().Object);
        _contextMock.Setup(context => context.Courses)
            .Returns(programs.SelectMany(program => program.Courses).ToList().BuildMockDbSet().Object);
        _contextMock.Setup(context => context.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.SetupGet(context => context.Assignments)
            .Returns(new List<Assignment>().BuildMockDbSet().Object);
        _contextMock.SetupGet(context => context.Materials)
            .Returns(new List<Material>().BuildMockDbSet().Object);
        _contextMock.Setup(context => context.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>(
                (operation, cancellationToken) => operation(cancellationToken));
        _contextMock.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
    }

    private void ConfigureGeneratedIds()
    {
        _contextMock.Setup(context => context.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(program =>
            {
                _addedProgram = program;
                program.Id = 99;
                var nextCourseId = 900L;
                var nextClassId = 1000L;
                foreach (var course in program.Courses.OrderBy(item => item.Name))
                {
                    course.Id = nextCourseId++;
                    course.ProgramId = program.Id;
                    foreach (var classEntity in course.Classes.OrderBy(item => item.Name))
                    {
                        classEntity.Id = nextClassId++;
                        classEntity.CourseId = course.Id;
                    }
                }
            });
    }

    private Program GetAddedProgram()
    {
        _contextMock.Verify(
            context => context.Programs.Add(It.IsAny<Program>()),
            Times.Once);
        return Assert.IsType<Program>(_addedProgram);
    }

    private DuplicateProgramCommandHandler CreateHandler() =>
        new(_contextMock.Object, _currentUserMock.Object, _storageMock.Object);

    private static Program CreateSourceProgram() => new()
    {
        Id = 10,
        Name = "Source program",
        Description = "Reusable description",
        Status = ProgramStatus.Active,
        StartDate = new DateOnly(2026, 9, 1),
        EndDate = new DateOnly(2026, 12, 1),
        CoordinatorId = 7,
        HopeSchoolLink = "Original reference",
        Courses =
        [
            new Course
            {
                Id = 101,
                ProgramId = 10,
                Name = "Course A",
                Level = CourseLevel.Elementary,
                Goal = "Reusable goal",
                Description = "Reusable course description",
                Status = CourseStatus.Archived,
                Classes =
                [
                    new Class
                    {
                        Id = 201,
                        Name = "Class A",
                        Capacity = 30,
                        Status = ClassStatus.InProgress,
                        MentorId = 7,
                        StartDate = new DateOnly(2026, 9, 1),
                        EndDate = new DateOnly(2026, 12, 1),
                        ScheduleSlots =
                        [
                            new ClassScheduleSlot(
                                DayOfWeek.Monday,
                                new TimeOnly(18, 0),
                                new TimeOnly(19, 30)),
                            new ClassScheduleSlot(
                                DayOfWeek.Wednesday,
                                new TimeOnly(19, 0),
                                new TimeOnly(20, 30))
                        ],
                        Sessions = [new Session { Id = 1 }],
                        Enrollments = [new Enrollment { Id = 1 }],
                        Assignments = [new Assignment { Id = 1 }],
                        Materials = [new Material { Id = 1 }]
                    }
                ]
            },
            new Course
            {
                Id = 102,
                ProgramId = 10,
                Name = "Course B",
                Level = CourseLevel.Beginner,
                Status = CourseStatus.Active,
                Classes =
                [
                    new Class
                    {
                        Id = 202,
                        Name = "Class B",
                        Capacity = 25,
                        Status = ClassStatus.Completed
                    }
                ]
            }
        ]
    };
}
