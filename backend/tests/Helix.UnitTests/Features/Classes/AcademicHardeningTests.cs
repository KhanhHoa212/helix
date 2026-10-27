using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.ArchiveClass;
using Helix.Application.Features.Classes.Commands.DeleteClass;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Programs.Commands.DeleteProgram;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class AcademicHardeningTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task UpdateClass_WhenRepairingLegacyMissingStart_PreservesExistingSessions(bool includesHistory)
    {
        var f = new Fixture();
        f.Class.Status = ClassStatus.InProgress;
        f.Class.Capacity = 20;
        f.Class.EndDate = new(2026, 12, 20);
        f.Class.Sessions.Add(new() { Id = 10, ClassId = f.Class.Id,
            SessionDate = new(2026, 10, 1), Status = SessionStatus.Done });
        f.Db.Setup(c => c.ExecuteClassScheduleAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
        var command = new UpdateClassCommand(f.Class.Id, "Class", 20, ClassStatus.InProgress,
            includesHistory ? new(2026, 9, 1) : new(2026, 10, 2), f.Class.EndDate, null, null);

        if (includesHistory)
        {
            await new UpdateClassCommandHandler(f.Db.Object, f.Clock).Handle(command, default);
            Assert.Equal(command.StartDate, f.Class.StartDate);
        }
        else
        {
            await Assert.ThrowsAsync<ConflictException>(() =>
                new UpdateClassCommandHandler(f.Db.Object, f.Clock).Handle(command, default));
            f.NotSaved();
        }
        Assert.Equal(SessionStatus.Done, Assert.Single(f.Class.Sessions).Status);
    }

    [Theory]
    [InlineData(UserRole.Mentor, UserStatus.Active)]
    [InlineData(UserRole.Coordinator, UserStatus.Inactive)]
    public async Task UpdateProgram_WhenCoordinatorIsNotEligible_RejectsWithoutMutation(UserRole role, UserStatus status)
    {
        var f = new Fixture();
        f.Db.SetupGet(c => c.Users).Returns(new List<User> { new() { Id = 7, Role = role, Status = status } }.BuildMockDbSet().Object);
        await Assert.ThrowsAsync<ConflictException>(() =>
            new UpdateProgramCommandHandler(f.Db.Object, f.Clock).Handle(new(f.Program.Id, "Changed", null,
                f.Program.Status, f.Program.StartDate, f.Program.EndDate, null, 7), default));
        Assert.Null(f.Program.CoordinatorId);
        Assert.NotEqual("Changed", f.Program.Name);
        f.NotSaved();
    }

    [Fact]
    public void PeriodQueue_WhenClassFallsOutsideProgram_RequiresReview()
    {
        var f = new Fixture();
        f.Class.StartDate = new(2025, 12, 31);
        f.Class.EndDate = new(2026, 10, 1);
        Assert.Single(ClassSetupIssues.Filter(f.Db.Object.Classes, ClassSetupIssueFilter.Period));
        f.Class.StartDate = new(2026, 1, 1);
        Assert.Empty(ClassSetupIssues.Filter(f.Db.Object.Classes, ClassSetupIssueFilter.Period));
    }

    [Theory]
    [InlineData("library")]
    [InlineData("assessment")]
    [InlineData("bank")]
    public async Task DeleteClass_WithModernDependencies_RejectsWithoutDeleting(string dependency)
    {
        var f = new Fixture();
        if (dependency == "library") f.ClassMaterials.Add(new() { ClassId = f.Class.Id });
        if (dependency == "assessment") f.Assessments.Add(new() { ClassId = f.Class.Id });
        if (dependency == "bank") f.Banks.Add(new() { ClassId = f.Class.Id });

        await Assert.ThrowsAsync<ConflictException>(() =>
            new DeleteClassCommandHandler(f.Db.Object).Handle(new(f.Class.Id), default));

        Assert.False(AcademicDeletionPolicy.DeletableClasses(f.Db.Object).Any());
        f.Db.Verify(c => c.Classes.Remove(It.IsAny<Class>()), Times.Never);
        f.NotSaved();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task DeleteProgram_WithAssessmentOrBank_RejectsBeforeForeignKeyFailure(bool assessment)
    {
        var f = new Fixture();
        f.Program.Courses.Clear();
        f.Db.SetupGet(c => c.Courses).Returns(new List<Course>().BuildMockDbSet().Object);
        if (assessment) f.Assessments.Add(new() { ProgramId = f.Program.Id });
        else f.Banks.Add(new() { ProgramId = f.Program.Id });

        await Assert.ThrowsAsync<ConflictException>(() =>
            new DeleteProgramCommandHandler(f.Db.Object).Handle(new(f.Program.Id), default));

        Assert.False(AcademicDeletionPolicy.DeletablePrograms(f.Db.Object).Any());
        f.NotSaved();
    }

    [Fact]
    public async Task UpdateProgram_WhenShrinkingExcludesArchivedClass_RejectsWithoutChangingChildDates()
    {
        var f = new Fixture();
        f.Class.Status = ClassStatus.Archived;
        f.Class.StartDate = new(2026, 10, 1);
        f.Class.EndDate = new(2026, 10, 30);

        await Assert.ThrowsAsync<ConflictException>(() => new UpdateProgramCommandHandler(f.Db.Object, f.Clock)
            .Handle(new(f.Program.Id, "Program", null, ProgramStatus.Active,
                new(2026, 10, 20), new(2026, 10, 30), null), default));

        Assert.Equal(new DateOnly(2026, 10, 1), f.Class.StartDate);
        f.NotSaved();
    }

    [Fact]
    public async Task ArchiveClass_WhenCompletedWithHistoricalMembership_PreservesMembership()
    {
        var f = new Fixture();
        f.Class.Status = ClassStatus.Completed;
        f.Class.Enrollments.Add(new() { ClassId = f.Class.Id, Status = EnrollmentStatus.Active, StudentId = 50 });
        f.Db.SetupGet(c => c.Enrollments).Returns(f.Class.Enrollments.ToList().BuildMockDbSet().Object);

        await new ArchiveClassCommandHandler(f.Db.Object, f.Clock).Handle(new(f.Class.Id), default);

        Assert.Equal(ClassStatus.Archived, f.Class.Status);
        Assert.Equal(EnrollmentStatus.Active, Assert.Single(f.Class.Enrollments).Status);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CopyMaterials_WithModernAttachment_CreatesIndependentClassAttachmentOnce(bool alsoLegacy)
    {
        var f = new Fixture();
        var source = new Material { Id = 20, Title = "Lesson", FileType = FileType.Pdf,
            FileUrl = "source.pdf", SkillAreaId = 1, UploadedBy = 7, LibraryOwnerId = 7,
            ClassMaterials = [new() { ClassId = f.Class.Id }] };
        if (alsoLegacy) f.Class.Materials.Add(source);
        f.Materials.Add(source);
        var copies = new List<Material>();
        f.Db.Setup(c => c.Materials.AddRange(It.IsAny<IEnumerable<Material>>()))
            .Callback<IEnumerable<Material>>(items => copies.AddRange(items));
        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.CopyFileAsync("source.pdf", It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync("copy.pdf");

        var result = await ClassTemplateContentCopier.CopyAsync(f.Db.Object, storage.Object, f.Class,
            99, false, true, new List<string>(), default);

        Assert.Equal(1, result.MaterialsCopiedCount);
        var copy = Assert.Single(copies);
        Assert.Equal("copy.pdf", copy.FileUrl);
        Assert.Equal(99, copy.ClassId);
        Assert.Equal(99, Assert.Single(copy.ClassMaterials).ClassId);
        Assert.Null(copy.LibraryOwnerId);
        Assert.Equal("source.pdf", source.FileUrl);
        storage.Verify(s => s.CopyFileAsync("source.pdf", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        public Helix.Domain.Entities.Program Program { get; } = new() { Id = 1, Status = ProgramStatus.Active,
            StartDate = new(2026, 1, 1), EndDate = new(2026, 12, 31) };
        public Class Class { get; }
        public List<Material> Materials { get; } = [];
        public List<ClassMaterial> ClassMaterials { get; } = [];
        public List<Assessment> Assessments { get; } = [];
        public List<QuestionBank> Banks { get; } = [];
        public IDateTimeService Clock { get; } = Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 11, 1, 0, 0, 0, DateTimeKind.Utc));
        public Fixture()
        {
            var course = new Course { Id = 2, ProgramId = 1, Program = Program };
            Class = new() { Id = 3, CourseId = 2, Course = course };
            Program.Courses.Add(course);
            course.Classes.Add(Class);
            Db.SetupGet(c => c.Programs).Returns(new List<Helix.Domain.Entities.Program> { Program }.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Courses).Returns(new List<Course> { course }.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Classes).Returns(new List<Class> { Class }.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
            Db.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
            Db.SetupGet(c => c.Assignments).Returns(new List<Assignment>().BuildMockDbSet().Object);
            Db.SetupGet(c => c.Materials).Returns(Materials.BuildMockDbSet().Object);
            Db.SetupGet(c => c.ClassMaterials).Returns(ClassMaterials.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Assessments).Returns(Assessments.BuildMockDbSet().Object);
            Db.SetupGet(c => c.QuestionBanks).Returns(Banks.BuildMockDbSet().Object);
            Db.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
        }
        public void NotSaved() => Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
