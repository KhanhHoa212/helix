using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.Common;
using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Update;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class StudentLevelWordingTests
{
    [Theory]
    [InlineData("A1", "Beginner")]
    [InlineData("A1", null)]
    [InlineData("a1", "beginner")]
    [InlineData("", "")]
    [InlineData(null, null)]
    public void Describe_ForTheUntouchedDefault_SaysTheLevelWasNotMeasured(string? cefr, string? course)
    {
        Assert.True(StudentLevelWording.IsUnmeasuredDefault(cefr, course));
        Assert.Equal(StudentLevelWording.Unmeasured, StudentLevelWording.Describe(cefr, course));
    }

    [Theory]
    [InlineData("A2", "Elementary", "A2 (Elementary)")]
    [InlineData("B1", "Intermediate", "B1 (Intermediate)")]
    [InlineData("B1", null, "B1")]
    [InlineData("A1", "Elementary", "A1 (Elementary)")]
    public void Describe_ForALevelThatWasSet_KeepsIt(string cefr, string? course, string expected)
    {
        Assert.False(StudentLevelWording.IsUnmeasuredDefault(cefr, course));
        Assert.Equal(expected, StudentLevelWording.Describe(cefr, course));
    }
}

public class StudentAiMemoryStoreTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 17, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task GetOrCreateAsync_WhenTheStudentHasNoRow_AddsADefaultRowWithoutSaving()
    {
        // Arrange
        var (context, dbSet) = CreateContext([]);

        // Act
        var memory = await StudentAiMemoryStore.GetOrCreateAsync(context.Object, 10, Now, CancellationToken.None);

        // Assert
        Assert.Equal(10, memory.StudentId);
        Assert.Equal("{}", memory.LearningMemoryJson);
        Assert.Equal(Now, memory.CreatedAt);
        dbSet.Verify(d => d.Add(It.Is<StudentAiMemory>(m => ReferenceEquals(m, memory))), Times.Once);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetOrCreateAsync_WhenTheRowExists_ReturnsItAndAddsNothing()
    {
        // Arrange
        var existing = new StudentAiMemory { StudentId = 10, LearningMemoryJson = """{"ActiveWeaknesses":["Tenses"]}""" };
        var (context, dbSet) = CreateContext([existing]);

        // Act
        var memory = await StudentAiMemoryStore.GetOrCreateAsync(context.Object, 10, Now, CancellationToken.None);

        // Assert
        Assert.Same(existing, memory);
        dbSet.Verify(d => d.Add(It.IsAny<StudentAiMemory>()), Times.Never);
    }

    [Fact]
    public async Task SaveAsync_WhenTheSaveSucceeds_SavesOnceAndDoesNotReapply()
    {
        // Arrange
        var memory = new StudentAiMemory { StudentId = 10 };
        var (context, _) = CreateContext([memory]);
        var reapplied = 0;

        // Act
        await StudentAiMemoryStore.SaveAsync(context.Object, memory, _ => reapplied++, CancellationToken.None);

        // Assert
        Assert.Equal(0, reapplied);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task SaveAsync_WhenTheSaveFailsForAnotherReason_PropagatesWithoutRetrying()
    {
        // Arrange
        var memory = new StudentAiMemory { StudentId = 10 };
        var (context, _) = CreateContext([memory]);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("boom"));
        var reapplied = 0;

        // Act + Assert
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => StudentAiMemoryStore.SaveAsync(context.Object, memory, _ => reapplied++, CancellationToken.None));
        Assert.Equal(0, reapplied);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task SaveAsync_WhenTheMemoryRowConflicts_ReloadsThenReappliesAndSavesAgain()
    {
        // Arrange: another request saved first, so the first save reports a conflict on the memory row.
        var memory = new StudentAiMemory { Id = 5, StudentId = 10, LearningMemoryJson = "stale", UpdatedAt = Now };
        var (context, _) = CreateContext([memory]);
        using var tracker = Tracker();
        tracker.Attach(memory);
        var saves = 0;
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns(() => ++saves == 1 ? Task.FromException<int>(ConflictOn(tracker, memory)) : Task.FromResult(1));
        var reloads = 0;
        var reapplied = 0;

        Task Reload(EntityEntry entry, CancellationToken _)
        {
            reloads++;
            Assert.Same(memory, entry.Entity);
            memory.LearningMemoryJson = "fresh"; // what the other request saved
            return Task.CompletedTask;
        }

        void Reapply(StudentAiMemory row)
        {
            reapplied++;
            row.LearningMemoryJson += "+mine";
        }

        // Act
        await StudentAiMemoryStore.SaveAsync(context.Object, memory, Reapply, Reload, CancellationToken.None);

        // Assert: this request's change sits on top of the other request's data, and nothing was lost.
        Assert.Equal(1, reloads);
        Assert.Equal(1, reapplied);
        Assert.Equal(2, saves);
        Assert.Equal("fresh+mine", memory.LearningMemoryJson);
    }

    [Fact]
    public async Task SaveAsync_WhenAnotherEntityConflicts_PropagatesWithoutReloading()
    {
        // Arrange: the conflict is on a session, not on the memory row, so reapplying the memory change would not help.
        var memory = new StudentAiMemory { Id = 5, StudentId = 10 };
        var session = new AiPracticeSession { Id = 3, StudentId = 10 };
        var (context, _) = CreateContext([memory]);
        using var tracker = Tracker();
        tracker.Attach(session);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns(() => Task.FromException<int>(ConflictOn(tracker, session)));
        var reloads = 0;

        // Act + Assert
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => StudentAiMemoryStore.SaveAsync(
            context.Object, memory, _ => { }, (_, _) => { reloads++; return Task.CompletedTask; }, CancellationToken.None));
        Assert.Equal(0, reloads);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task SaveAsync_WhenTheConflictKeepsHappening_GivesUpAfterThreeTries()
    {
        // Arrange
        var memory = new StudentAiMemory { Id = 5, StudentId = 10 };
        var (context, _) = CreateContext([memory]);
        using var tracker = Tracker();
        tracker.Attach(memory);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns(() => Task.FromException<int>(ConflictOn(tracker, memory)));
        var reapplied = 0;

        // Act + Assert
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => StudentAiMemoryStore.SaveAsync(
            context.Object, memory, _ => reapplied++, (_, _) => Task.CompletedTask, CancellationToken.None));
        Assert.Equal(2, reapplied);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(3));
    }

    [Fact]
    public async Task SaveAsync_WhenTwoRequestsCreateTheRowAtOnce_AppliesTheChangeOnTheWinnersRow()
    {
        // Arrange: this request built a new row (no id yet), but another request saved a row for the student first.
        var created = new StudentAiMemory { StudentId = 10, LearningMemoryJson = "mine" };
        var winner = new StudentAiMemory { Id = 77, StudentId = 10, LearningMemoryJson = "theirs" };
        var (context, dbSet) = CreateContext([winner]);
        var saves = 0;
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns(() => ++saves == 1 ? Task.FromException<int>(new DbUpdateException("duplicate key")) : Task.FromResult(1));
        StudentAiMemory? reappliedOn = null;

        // Act
        await StudentAiMemoryStore.SaveAsync(context.Object, created, row =>
        {
            reappliedOn = row;
            row.LearningMemoryJson += "+mine";
        }, CancellationToken.None);

        // Assert
        Assert.Same(winner, reappliedOn);
        Assert.Equal("theirs+mine", winner.LearningMemoryJson);
        Assert.Equal(2, saves);
        dbSet.Verify(d => d.Remove(It.Is<StudentAiMemory>(m => ReferenceEquals(m, created))), Times.Once);
    }

    [Fact]
    public async Task SaveAsync_WhenANewRowFailsButNoRowExists_PropagatesTheOriginalError()
    {
        // Arrange: not a lost race (for example the student was removed), so the failure must not be hidden.
        var created = new StudentAiMemory { StudentId = 10 };
        var (context, dbSet) = CreateContext([]);
        var failure = new DbUpdateException("foreign key");
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(failure);
        var reapplied = 0;

        // Act + Assert
        var thrown = await Assert.ThrowsAsync<DbUpdateException>(
            () => StudentAiMemoryStore.SaveAsync(context.Object, created, _ => reapplied++, CancellationToken.None));
        Assert.Same(failure, thrown);
        Assert.Equal(0, reapplied);
        dbSet.Verify(d => d.Remove(It.IsAny<StudentAiMemory>()), Times.Never);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task SaveAsync_WhenAnExistingRowFailsToSave_PropagatesWithoutLookingForAWinner()
    {
        // Arrange: a row that already has an id was not being created, so there is no race to resolve.
        var memory = new StudentAiMemory { Id = 5, StudentId = 10 };
        var (context, dbSet) = CreateContext([memory]);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException("boom"));

        // Act + Assert
        await Assert.ThrowsAsync<DbUpdateException>(
            () => StudentAiMemoryStore.SaveAsync(context.Object, memory, _ => { }, CancellationToken.None));
        dbSet.Verify(d => d.Remove(It.IsAny<StudentAiMemory>()), Times.Never);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    // A database-free context: it only supplies the tracked entry that EF places in a concurrency exception.
    private static ApplicationDbContext Tracker() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseNpgsql("Host=localhost;Port=5432;Database=unused;Username=unused;Password=unused").Options);

    private static DbUpdateConcurrencyException ConflictOn(ApplicationDbContext tracker, object entity)
    {
        // EF only keeps entries that have pending changes in the exception, and a real conflict is always on one.
        var tracked = tracker.Entry(entity);
        tracked.State = EntityState.Modified;
#pragma warning disable EF1001 // the exception takes EF's own update entry, which is only reachable through this accessor
        var entry = (IUpdateEntry)tracked.GetInfrastructure();
#pragma warning restore EF1001
        return new DbUpdateConcurrencyException("The row was changed by another request.", [entry]);
    }

    private static (Mock<IApplicationDbContext> Context, Mock<DbSet<StudentAiMemory>> DbSet) CreateContext(List<StudentAiMemory> memories)
    {
        var dbSet = memories.BuildMockDbSet();
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.StudentAiMemories).Returns(dbSet.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return (context, dbSet);
    }
}
