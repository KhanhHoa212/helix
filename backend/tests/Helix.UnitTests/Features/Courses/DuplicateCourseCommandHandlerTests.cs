using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Courses.Commands.DuplicateCourse;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

using Program = Helix.Domain.Entities.Program;

public class DuplicateCourseCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IFileStorageService> _storageMock = new();

    [Fact]
    public async Task Handle_WhenOnlyCourseIsRequested_CopiesReusableCourseFields()
    {
        var source = CreateSourceCourse();
        var targetProgram = new Program
        {
            Id = 20,
            Name = "Target program",
            Status = ProgramStatus.Active
        };
        ConfigureContext([source], [targetProgram]);
        Course? addedCourse = null;
        _contextMock.Setup(context => context.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(course =>
            {
                course.Id = 99;
                addedCourse = course;
            });

        var result = await CreateHandler().Handle(
            new DuplicateCourseCommand(
                source.Id,
                targetProgram.Id,
                "  New course  ",
                false,
                false,
                false,
                false),
            CancellationToken.None);

        Assert.NotNull(addedCourse);
        Assert.Equal(99, result.CreatedCourseId);
        Assert.Equal("New course", result.CreatedName);
        Assert.Equal(targetProgram.Id, result.TargetProgramId);
        Assert.Equal(source.Level, addedCourse.Level);
        Assert.Equal(source.Goal, addedCourse.Goal);
        Assert.Equal(source.Description, addedCourse.Description);
        Assert.Equal(CourseStatus.Active, addedCourse.Status);
        Assert.Empty(addedCourse.Classes);
        Assert.Equal(0, result.ClassesCreatedCount);
        Assert.Equal(0, result.WeeklySchedulesCopiedCount);
        Assert.Equal(0, result.AssignmentsCopiedCount);
        Assert.Equal(0, result.MaterialsCopiedCount);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenTemplatesAndSchedulesAreRequested_CopiesOnlyReusableClassConfiguration()
    {
        var source = CreateSourceCourse();
        var targetProgram = new Program { Id = 20, Status = ProgramStatus.Draft };
        ConfigureContext([source], [targetProgram]);
        Course? addedCourse = null;
        _contextMock.Setup(context => context.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(course =>
            {
                course.Id = 99;
                addedCourse = course;
            });

        var result = await CreateHandler().Handle(
            new DuplicateCourseCommand(
                source.Id,
                targetProgram.Id,
                "Template copy",
                true,
                true,
                false,
                false),
            CancellationToken.None);

        Assert.NotNull(addedCourse);
        Assert.Equal(2, result.ClassesCreatedCount);
        Assert.Equal(1, result.WeeklySchedulesCopiedCount);
        Assert.Equal(2, addedCourse.Classes.Count);

        var scheduledClass = addedCourse.Classes.Single(classEntity => classEntity.Name == "Class A");
        Assert.Equal((short)30, scheduledClass.Capacity);
        Assert.Equal(ClassStatus.Upcoming, scheduledClass.Status);
        Assert.Null(scheduledClass.MentorId);
        Assert.Null(scheduledClass.StartDate);
        Assert.Null(scheduledClass.EndDate);
        Assert.Equal(2, scheduledClass.ScheduleSlots?.Count);
        Assert.Equal("T2 (18:00 - 19:30), T4 (19:00 - 20:30)", scheduledClass.SchedulePattern);
        Assert.NotSame(source.Classes.First().ScheduleSlots, scheduledClass.ScheduleSlots);
        Assert.Empty(scheduledClass.Sessions);
        Assert.Empty(scheduledClass.Enrollments);
        Assert.Empty(scheduledClass.Assignments);
        Assert.Empty(scheduledClass.Materials);

        var legacyClass = addedCourse.Classes.Single(classEntity => classEntity.Name == "Class B");
        Assert.Null(legacyClass.ScheduleSlots);
        Assert.Null(legacyClass.SchedulePattern);
    }

    [Fact]
    public async Task Handle_WhenTemplatesAreRequestedWithoutSchedules_LeavesSchedulesEmpty()
    {
        var source = CreateSourceCourse();
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);
        Course? addedCourse = null;
        _contextMock.Setup(context => context.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(course => addedCourse = course);

        var result = await CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "No schedules", true, false, false, false),
            CancellationToken.None);

        Assert.NotNull(addedCourse);
        Assert.Equal(2, result.ClassesCreatedCount);
        Assert.Equal(0, result.WeeklySchedulesCopiedCount);
        Assert.All(addedCourse.Classes, classEntity =>
        {
            Assert.Null(classEntity.ScheduleSlots);
            Assert.Null(classEntity.SchedulePattern);
        });
    }

    [Fact]
    public async Task Handle_WhenClassContentIsRequested_CopiesContentIntoMatchingClassTemplates()
    {
        var source = CreateSourceCourse();
        var sourceClass = source.Classes.First();
        sourceClass.Assignments =
        [
            new Assignment
            {
                Id = 301,
                ClassId = sourceClass.Id,
                Title = "Vocabulary review",
                Instructions = "Complete all questions",
                SkillAreaId = 3,
                Deadline = new DateTimeOffset(2026, 10, 5, 12, 0, 0, TimeSpan.Zero),
                MaxScore = 50,
                Status = AssignmentStatus.Published,
                AllowResubmission = true,
                MaxResubmissionCount = 2,
                MaxSubmissionFiles = 2,
                CreatedBy = 7,
                Attachments =
                [
                    new AssignmentAttachment
                    {
                        Id = 401,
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
                FileSize = 1024,
                SkillAreaId = 3,
                Level = MaterialLevel.Elementary,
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
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);
        _contextMock.Setup(context => context.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(course =>
            {
                course.Id = 99;
                var nextClassId = 900L;
                foreach (var classEntity in course.Classes.OrderBy(item => item.Name))
                {
                    classEntity.Id = nextClassId++;
                }
            });

        var copiedAssignments = new List<Assignment>();
        var copiedMaterials = new List<Material>();
        _contextMock.Setup(context => context.Assignments.AddRange(It.IsAny<IEnumerable<Assignment>>()))
            .Callback<IEnumerable<Assignment>>(items => copiedAssignments.AddRange(items));
        _contextMock.Setup(context => context.Materials.AddRange(It.IsAny<IEnumerable<Material>>()))
            .Callback<IEnumerable<Material>>(items => copiedMaterials.AddRange(items));
        _storageMock.Setup(storage => storage.CopyFileAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string sourceKey, string fileName, CancellationToken _) =>
                $"copies/{Path.GetFileNameWithoutExtension(fileName)}-{Path.GetExtension(sourceKey).TrimStart('.')}");

        var result = await CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "Content copy", true, false, true, true),
            CancellationToken.None);

        Assert.Equal(1, result.AssignmentsCopiedCount);
        Assert.Equal(2, result.MaterialsCopiedCount);
        var assignment = Assert.Single(copiedAssignments);
        Assert.Equal(900, assignment.ClassId);
        Assert.Equal(AssignmentStatus.Draft, assignment.Status);
        Assert.Empty(assignment.Submissions);
        Assert.NotEqual(
            sourceClass.Assignments.Single().Attachments.Single().FileUrl,
            assignment.Attachments.Single().FileUrl);

        Assert.Equal(2, copiedMaterials.Count);
        Assert.All(copiedMaterials, item => Assert.Equal(900, item.ClassId));
        Assert.NotEqual(
            sourceClass.Materials.First(item => item.FileType == FileType.Pdf).FileUrl,
            copiedMaterials.Single(item => item.FileType == FileType.Pdf).FileUrl);
        Assert.Equal(
            "https://example.com/reference",
            copiedMaterials.Single(item => item.FileType == FileType.Link).FileUrl);
        _storageMock.Verify(storage => storage.CopyFileAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
        _contextMock.Verify(
            context => context.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WhenStoredContentCopyFails_CleansUpFilesAlreadyCopied()
    {
        var source = CreateSourceCourse();
        source.Classes.First().Assignments =
        [
            new Assignment
            {
                Id = 301,
                Title = "Template",
                SkillAreaId = 1,
                Deadline = new DateTimeOffset(2026, 10, 5, 12, 0, 0, TimeSpan.Zero),
                CreatedBy = 7,
                Attachments =
                [
                    new AssignmentAttachment
                    {
                        FileName = "first.pdf",
                        FileUrl = "assignments/first.pdf"
                    },
                    new AssignmentAttachment
                    {
                        FileName = "second.pdf",
                        FileUrl = "assignments/second.pdf"
                    }
                ]
            }
        ];
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);
        _contextMock.Setup(context => context.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(course =>
            {
                course.Id = 99;
                var nextClassId = 900L;
                foreach (var classEntity in course.Classes.OrderBy(item => item.Name))
                {
                    classEntity.Id = nextClassId++;
                }
            });
        _storageMock.SetupSequence(storage => storage.CopyFileAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("copies/first.pdf")
            .ThrowsAsync(new InvalidOperationException("R2 copy failed"));
        _storageMock.Setup(storage => storage.DeleteFileAsync(
                It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        await Assert.ThrowsAsync<InvalidOperationException>(() => CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "Failed copy", true, false, true, false),
            CancellationToken.None));

        _storageMock.Verify(storage => storage.DeleteFileAsync(
            "copies/first.pdf", It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(context => context.Assignments.AddRange(
            It.IsAny<IEnumerable<Assignment>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenSourceIsArchived_AllowsUsingItAsTemplate()
    {
        var source = CreateSourceCourse();
        source.Status = CourseStatus.Archived;
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);
        Course? addedCourse = null;
        _contextMock.Setup(context => context.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(course => addedCourse = course);

        await CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "From archive", false, false, false, false),
            CancellationToken.None);

        Assert.Equal(CourseStatus.Active, addedCourse?.Status);
    }

    [Fact]
    public async Task Handle_WhenSourceDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext([], [new Program { Id = 20, Status = ProgramStatus.Active }]);

        await Assert.ThrowsAsync<NotFoundException>(() => CreateHandler().Handle(
            new DuplicateCourseCommand(999, 20, "Missing source", false, false, false, false),
            CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenTargetProgramDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext([CreateSourceCourse()], []);

        await Assert.ThrowsAsync<NotFoundException>(() => CreateHandler().Handle(
            new DuplicateCourseCommand(10, 999, "Missing target", false, false, false, false),
            CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenTargetProgramIsArchived_ThrowsConflictException()
    {
        ConfigureContext(
            [CreateSourceCourse()],
            [new Program { Id = 20, Status = ProgramStatus.Archived }]);

        await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            new DuplicateCourseCommand(10, 20, "Archived target", false, false, false, false),
            CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenSourceClassCapacityIsInvalid_RejectsWholeGraph()
    {
        var source = CreateSourceCourse();
        source.Classes.First().Capacity = 0;
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);

        await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "Invalid template", true, false, false, false),
            CancellationToken.None));

        _contextMock.Verify(context => context.Courses.Add(It.IsAny<Course>()), Times.Never);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenSourceScheduleIsInvalid_RejectsWholeGraph()
    {
        var source = CreateSourceCourse();
        source.Classes.First().ScheduleSlots =
        [
            new ClassScheduleSlot(
                DayOfWeek.Monday,
                new TimeOnly(20, 0),
                new TimeOnly(19, 0))
        ];
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);

        await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "Invalid schedule", true, true, false, false),
            CancellationToken.None));

        _contextMock.Verify(context => context.Courses.Add(It.IsAny<Course>()), Times.Never);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("review")]
    [InlineData("approved")]
    public async Task Handle_WhenInteractiveContentIsRequested_CopiesExerciseForNewReview(string status)
    {
        var source = CreateSourceCourse();
        var sourceAssignment = source.Classes.First().Assignments.Single();
        sourceAssignment.Exercise = new AssignmentExercise
        {
            SourceKey = "private/source.pdf",
            SourceName = "source.pdf",
            Status = status,
            ApprovedBy = 7,
            ApprovedAt = DateTimeOffset.UtcNow,
            PagesJson = "[{\"number\":1,\"text\":\"source\",\"method\":\"ocr\",\"warnings\":[],\"imageKey\":\"private/page.png\"}]"
        };
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);
        _contextMock.Setup(context => context.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(course =>
            {
                course.Id = 99;
                foreach (var classEntity in course.Classes)
                    classEntity.Id = 900;
            });
        var copied = new List<Assignment>();
        _contextMock.Setup(context => context.Assignments.AddRange(It.IsAny<IEnumerable<Assignment>>()))
            .Callback<IEnumerable<Assignment>>(items => copied.AddRange(items));
        _storageMock.Setup(storage => storage.CopyFileAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string key, string _, CancellationToken _) => $"copies/{key}");

        var result = await CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "Interactive copy", true, false, true, false),
            CancellationToken.None);

        var assignment = Assert.Single(copied);
        var exercise = Assert.IsType<AssignmentExercise>(assignment.Exercise);
        Assert.Equal(1, result.AssignmentsCopiedCount);
        Assert.Equal(900, assignment.ClassId);
        Assert.Equal(AssignmentStatus.Draft, assignment.Status);
        Assert.Empty(assignment.Submissions);
        Assert.Equal("review", exercise.Status);
        Assert.Null(exercise.ApprovedBy);
        Assert.Null(exercise.ApprovedAt);
        Assert.Equal("copies/private/source.pdf", exercise.SourceKey);
        Assert.Equal("copies/private/page.png",
            Assert.Single(Helix.Application.Features.Exercises.ExerciseJson.Pages(exercise.PagesJson)).ImageKey);
        Assert.Equal("{}", exercise.QuestionImagesJson);
        Assert.Equal(status, sourceAssignment.Exercise.Status);
        _storageMock.Verify(storage => storage.CopyFileAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Theory]
    [InlineData("queued")]
    [InlineData("processing")]
    [InlineData("failed")]
    public async Task Handle_WhenExerciseIsUnfinished_RejectsBeforeTransaction(string status)
    {
        var source = CreateSourceCourse();
        source.Classes.First().Assignments.Single().Exercise = new AssignmentExercise { Status = status };
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);

        await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "Copy", true, false, true, false),
            CancellationToken.None));

        _contextMock.Verify(context => context.ExecuteInTransactionAsync(
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAssignmentsAreNotRequested_DoesNotCopyOrBlockUnfinishedExercises()
    {
        var source = CreateSourceCourse();
        source.Classes.First().Assignments.Single().Exercise = new AssignmentExercise { Status = "processing" };
        ConfigureContext([source], [new Program { Id = 20, Status = ProgramStatus.Active }]);

        var result = await CreateHandler().Handle(
            new DuplicateCourseCommand(source.Id, 20, "Configuration only", true, false, false, false),
            CancellationToken.None);

        Assert.Equal(0, result.AssignmentsCopiedCount);
        _storageMock.Verify(storage => storage.CopyFileAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private void ConfigureContext(List<Course> courses, List<Program> programs)
    {
        _contextMock.Setup(context => context.Courses).Returns(courses.BuildMockDbSet().Object);
        _contextMock.Setup(context => context.Programs).Returns(programs.BuildMockDbSet().Object);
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

    private DuplicateCourseCommandHandler CreateHandler() =>
        new(_contextMock.Object, _storageMock.Object);

    private static Course CreateSourceCourse() => new()
    {
        Id = 10,
        ProgramId = 1,
        Name = "Source course",
        Level = CourseLevel.Elementary,
        Goal = "Reusable learning goal",
        Description = "Reusable course description",
        Status = CourseStatus.Active,
        Classes =
        [
            new Class
            {
                Id = 101,
                Name = "Class A",
                Capacity = 30,
                Status = ClassStatus.InProgress,
                MentorId = 7,
                StartDate = new DateOnly(2026, 9, 1),
                EndDate = new DateOnly(2026, 12, 1),
                SchedulePattern = "Legacy text must be regenerated",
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
            },
            new Class
            {
                Id = 102,
                Name = "Class B",
                Capacity = 25,
                Status = ClassStatus.Archived,
                SchedulePattern = "Legacy text only"
            }
        ]
    };
}
