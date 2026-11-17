using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.Common;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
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

    private static (Mock<IApplicationDbContext> Context, Mock<DbSet<StudentAiMemory>> DbSet) CreateContext(List<StudentAiMemory> memories)
    {
        var dbSet = memories.BuildMockDbSet();
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.StudentAiMemories).Returns(dbSet.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return (context, dbSet);
    }
}
