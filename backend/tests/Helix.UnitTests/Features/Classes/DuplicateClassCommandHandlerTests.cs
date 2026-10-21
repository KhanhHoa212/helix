using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.DuplicateClass;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class DuplicateClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IFileStorageService> _storageMock = new();

    [Fact]
    public async Task Handle_WhenCopyScheduleIsSelected_CopiesOnlyReusableConfiguration()
    {
        var source = CreateSourceClass();
        var targetCourse = new Course { Id = 20, Name = "Target", Status = CourseStatus.Active };
        var classes = new List<Class> { source };
        ConfigureContext(classes, new List<Course> { targetCourse });
        Class? addedClass = null;
        _contextMock.Setup(c => c.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(item =>
            {
                item.Id = 99;
                addedClass = item;
                classes.Add(item);
            });

        var handler = CreateHandler();

        var result = await handler.Handle(
            new DuplicateClassCommand(source.Id, targetCourse.Id, "  New delivery class  ", true, false, false),
            CancellationToken.None);

        Assert.NotNull(addedClass);
        Assert.Equal(99, result.CreatedClassId);
        Assert.Equal("New delivery class", result.CreatedName);
        Assert.True(result.WeeklyScheduleCopied);
        Assert.Equal(source.Capacity, addedClass.Capacity);
        Assert.Equal(ClassStatus.Upcoming, addedClass.Status);
        Assert.Null(addedClass.MentorId);
        Assert.Null(addedClass.StartDate);
        Assert.Null(addedClass.EndDate);
        Assert.Equal(2, addedClass.ScheduleSlots?.Count);
        Assert.Equal("T2 (18:00 - 19:30), T4 (19:00 - 20:30)", addedClass.SchedulePattern);
        Assert.NotSame(source.ScheduleSlots, addedClass.ScheduleSlots);
        Assert.Empty(addedClass.Sessions);
        Assert.Empty(addedClass.Enrollments);
        Assert.Empty(addedClass.Assignments);
        Assert.Empty(addedClass.Materials);
        Assert.Equal(0, result.AssignmentsCopiedCount);
        Assert.Equal(0, result.MaterialsCopiedCount);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCopyScheduleIsNotSelected_LeavesScheduleEmpty()
    {
        var source = CreateSourceClass();
        var targetCourse = new Course { Id = 20, Name = "Target", Status = CourseStatus.Active };
        var classes = new List<Class> { source };
        ConfigureContext(classes, new List<Course> { targetCourse });
        Class? addedClass = null;
        _contextMock.Setup(c => c.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(item => addedClass = item);

        var handler = CreateHandler();

        var result = await handler.Handle(
            new DuplicateClassCommand(source.Id, targetCourse.Id, "Fresh class", false, false, false),
            CancellationToken.None);

        Assert.NotNull(addedClass);
        Assert.Null(addedClass.ScheduleSlots);
        Assert.Null(addedClass.SchedulePattern);
        Assert.False(result.WeeklyScheduleCopied);
    }

    [Fact]
    public async Task Handle_WhenSourceIsArchived_AllowsUsingItAsTemplate()
    {
        var source = CreateSourceClass();
        source.Status = ClassStatus.Archived;
        var targetCourse = new Course { Id = 20, Name = "Target", Status = CourseStatus.Active };
        var classes = new List<Class> { source };
        ConfigureContext(classes, new List<Course> { targetCourse });
        Class? addedClass = null;
        _contextMock.Setup(c => c.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(item => addedClass = item);

        var handler = CreateHandler();

        await handler.Handle(
            new DuplicateClassCommand(source.Id, targetCourse.Id, "From archive", false, false, false),
            CancellationToken.None);

        Assert.Equal(ClassStatus.Upcoming, addedClass?.Status);
    }

    [Fact]
    public async Task Handle_WhenContentIsSelected_CopiesDraftAssignmentsAndIndependentMaterials()
    {
        var source = CreateSourceClass();
        source.Assignments =
        [
            new Assignment
            {
                Id = 31,
                ClassId = source.Id,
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
                        Id = 41,
                        FileName = "worksheet.pdf",
                        FileUrl = "assignments/source-worksheet.pdf"
                    }
                ],
                Submissions = [new Submission { Id = 51 }]
            }
        ];
        source.Materials =
        [
            new Material
            {
                Id = 61,
                Title = "Lesson slides",
                FileType = FileType.Pdf,
                FileUrl = "materials/source-slides.pdf",
                FileSize = 1024,
                SkillAreaId = 3,
                Level = MaterialLevel.Elementary,
                ClassId = source.Id,
                UploadedBy = 7
            },
            new Material
            {
                Id = 62,
                Title = "Reference link",
                FileType = FileType.Link,
                FileUrl = "https://example.com/reference",
                SkillAreaId = 3,
                ClassId = source.Id,
                UploadedBy = 7
            }
        ];
        var targetCourse = new Course { Id = 20, Name = "Target", Status = CourseStatus.Active };
        var classes = new List<Class> { source };
        ConfigureContext(classes, [targetCourse]);
        _contextMock.Setup(c => c.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(item => item.Id = 99);

        var copiedAssignments = new List<Assignment>();
        var copiedMaterials = new List<Material>();
        _contextMock.Setup(c => c.Assignments.AddRange(It.IsAny<IEnumerable<Assignment>>()))
            .Callback<IEnumerable<Assignment>>(items => copiedAssignments.AddRange(items));
        _contextMock.Setup(c => c.Materials.AddRange(It.IsAny<IEnumerable<Material>>()))
            .Callback<IEnumerable<Material>>(items => copiedMaterials.AddRange(items));
        _storageMock.Setup(storage => storage.CopyFileAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string sourceKey, string fileName, CancellationToken _) =>
                $"copies/{Path.GetFileNameWithoutExtension(fileName)}-{Path.GetExtension(sourceKey).TrimStart('.')}");

        var result = await CreateHandler().Handle(
            new DuplicateClassCommand(source.Id, targetCourse.Id, "Content copy", false, true, true),
            CancellationToken.None);

        Assert.Equal(1, result.AssignmentsCopiedCount);
        Assert.Equal(2, result.MaterialsCopiedCount);
        var assignment = Assert.Single(copiedAssignments);
        Assert.Equal(99, assignment.ClassId);
        Assert.Equal(AssignmentStatus.Draft, assignment.Status);
        Assert.Equal(source.Assignments.Single().Deadline, assignment.Deadline);
        Assert.Empty(assignment.Submissions);
        var attachment = Assert.Single(assignment.Attachments);
        Assert.NotEqual(source.Assignments.Single().Attachments.Single().FileUrl, attachment.FileUrl);

        Assert.Equal(2, copiedMaterials.Count);
        var fileMaterial = copiedMaterials.Single(item => item.FileType == FileType.Pdf);
        Assert.NotEqual(source.Materials.First().FileUrl, fileMaterial.FileUrl);
        var linkMaterial = copiedMaterials.Single(item => item.FileType == FileType.Link);
        Assert.Equal("https://example.com/reference", linkMaterial.FileUrl);
        Assert.All(copiedMaterials, item => Assert.Equal(99, item.ClassId));
        _storageMock.Verify(storage => storage.CopyFileAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WhenStoredContentCopyFails_CleansUpFilesAlreadyCopied()
    {
        var source = CreateSourceClass();
        source.Assignments =
        [
            new Assignment
            {
                Id = 31,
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
        var classes = new List<Class> { source };
        ConfigureContext(classes, [new Course { Id = 20, Status = CourseStatus.Active }]);
        _contextMock.Setup(context => context.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(item => item.Id = 99);
        _storageMock.SetupSequence(storage => storage.CopyFileAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("copies/first.pdf")
            .ThrowsAsync(new InvalidOperationException("R2 copy failed"));
        _storageMock.Setup(storage => storage.DeleteFileAsync(
                It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        await Assert.ThrowsAsync<InvalidOperationException>(() => CreateHandler().Handle(
            new DuplicateClassCommand(source.Id, 20, "Failed copy", false, true, false),
            CancellationToken.None));

        _storageMock.Verify(storage => storage.DeleteFileAsync(
            "copies/first.pdf", It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(context => context.Assignments.AddRange(
            It.IsAny<IEnumerable<Assignment>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenSourceDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext([], [new Course { Id = 20, Status = CourseStatus.Active }]);
        var handler = CreateHandler();

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(
            new DuplicateClassCommand(999, 20, "New class", false, false, false),
            CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenTargetCourseDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext([CreateSourceClass()], []);
        var handler = CreateHandler();

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(
            new DuplicateClassCommand(10, 999, "New class", false, false, false),
            CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenTargetCourseIsArchived_ThrowsConflictException()
    {
        ConfigureContext(
            [CreateSourceClass()],
            [new Course { Id = 20, Status = CourseStatus.Archived }]);
        var handler = CreateHandler();

        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(
            new DuplicateClassCommand(10, 20, "New class", false, false, false),
            CancellationToken.None));
    }

    private void ConfigureContext(List<Class> classes, List<Course> courses)
    {
        _contextMock.Setup(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Courses).Returns(courses.BuildMockDbSet().Object);
        _contextMock.SetupGet(c => c.Assignments)
            .Returns(new List<Assignment>().BuildMockDbSet().Object);
        _contextMock.SetupGet(c => c.Materials)
            .Returns(new List<Material>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>(
                (operation, cancellationToken) => operation(cancellationToken));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
    }

    private DuplicateClassCommandHandler CreateHandler()
    {
        AcademicTestData.Prepare(_contextMock);
        return new(_contextMock.Object, _storageMock.Object);
    }

    [Fact]
    public async Task Handle_InteractiveAssignment_CopiesPrivateSourceAndRequiresNewReview()
    {
        var source = CreateSourceClass();
        source.Assignments.First().Exercise = new AssignmentExercise
        {
            SourceKey = "private/source.docx",
            SourceName = "source.docx",
            SourceSha256 = "hash",
            Status = "approved",
            ApprovedAt = DateTimeOffset.UtcNow,
            ApprovedBy = 7,
            PagesJson = "[{\"number\":1,\"text\":\"source\",\"method\":\"docx-native\",\"warnings\":[],\"imageKey\":\"\"}]",
            DraftJson = Helix.Application.Features.Exercises.ExerciseJson.Write(new Helix.Application.Features.Exercises.DTOs.ExerciseDraftDto(
                [new("q1", "SingleChoice", "Edited prompt", "", [new("A", "One"), new("B", "Two")], ["B"], 1, 1, true)], [1], "teacher edits"))
        };
        ConfigureContext([source], [new Course { Id = 20, Status = CourseStatus.Active }]);
        List<Assignment> copied = [];
        _contextMock.Setup(c => c.Assignments.AddRange(It.IsAny<IEnumerable<Assignment>>()))
            .Callback<IEnumerable<Assignment>>(items => copied.AddRange(items));
        _storageMock.Setup(s => s.CopyFileAsync("private/source.docx", "source.docx", It.IsAny<CancellationToken>())).ReturnsAsync("private/copy.docx");
        await CreateHandler().Handle(new(10, 20, "Copy", false, true, false), CancellationToken.None);
        var exercise = Assert.Single(copied).Exercise!;
        Assert.Equal("private/copy.docx", exercise.SourceKey);
        Assert.Equal("review", exercise.Status);
        Assert.Null(exercise.ApprovedAt); Assert.Null(exercise.ApprovedBy);
        Assert.Contains("teacher edits", exercise.DraftJson);
        var reviewedPages = Helix.Application.Features.Exercises.ExerciseJson.Draft(exercise.DraftJson).ReviewedPages;
        Assert.NotNull(reviewedPages);
        Assert.Empty(reviewedPages);
        var question = Assert.Single(Helix.Application.Features.Exercises.ExerciseJson.Draft(exercise.DraftJson).Questions);
        Assert.False(question.Reviewed); Assert.Equal(["B"], question.AcceptedAnswers);
        Assert.Equal("approved", source.Assignments.First().Exercise!.Status);
    }

    [Theory]
    [InlineData("queued")]
    [InlineData("processing")]
    [InlineData("failed")]
    public async Task Handle_UnfinishedExercise_RejectsBeforeTransaction(string status)
    {
        var source = CreateSourceClass(); source.Assignments.First().Exercise = new() { Status = status };
        ConfigureContext([source], [new Course { Id = 20, Status = CourseStatus.Active }]);
        await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(new(10, 20, "Copy", false, true, false), CancellationToken.None));
        _contextMock.Verify(c => c.ExecuteInTransactionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ExercisePageCopyFails_CleansCopiedSourceOnly()
    {
        var source = CreateSourceClass();
        source.Assignments.First().Exercise = new()
        {
            Status = "review",
            SourceKey = "original.pdf",
            SourceName = "original.pdf",
            PagesJson = "[{\"number\":1,\"text\":\"\",\"method\":\"ocr\",\"warnings\":[],\"imageKey\":\"original-page.png\"}]"
        };
        ConfigureContext([source], [new Course { Id = 20, Status = CourseStatus.Active }]);
        _storageMock.SetupSequence(s => s.CopyFileAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("copy.pdf").ThrowsAsync(new IOException("Storage unavailable"));
        await Assert.ThrowsAsync<IOException>(() => CreateHandler().Handle(new(10, 20, "Copy", false, true, false), CancellationToken.None));
        _storageMock.Verify(s => s.DeleteFileAsync("copy.pdf", It.IsAny<CancellationToken>()), Times.Once);
        _storageMock.Verify(s => s.DeleteFileAsync("original.pdf", It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Class CreateSourceClass() => new()
    {
        Id = 10,
        CourseId = 1,
        Name = "Source class",
        Capacity = 35,
        Status = ClassStatus.InProgress,
        MentorId = 7,
        StartDate = new DateOnly(2026, 9, 1),
        EndDate = new DateOnly(2026, 12, 1),
        SchedulePattern = "Legacy pattern that must be regenerated",
        ScheduleSlots =
        [
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            new ClassScheduleSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(20, 30))
        ],
        Sessions = [new Session { Id = 1 }],
        Enrollments = [new Enrollment { Id = 1 }],
        Assignments = [new Assignment { Id = 1 }],
        Materials = [new Material { Id = 1 }]
    };
}
