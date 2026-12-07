using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.Extensions.Logging.Abstractions;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.DictationPractice;

public class DictationPracticeSeedDataTests
{
    [Fact]
    public async Task SeedPersonalStarterDecksAsync_SeedsEmbeddedPacksForMatchingStudents_AndIsIdempotent()
    {
        var users = new List<User>
        {
            new()
            {
                Id = 101,
                Email = "student1@helix.com",
                FullName = "Student One",
                Role = UserRole.Student,
                Status = UserStatus.Active
            },
            new()
            {
                Id = 102,
                Email = "student2@helix.com",
                FullName = "Student Two",
                Role = UserRole.Student,
                Status = UserStatus.Active
            }
        };

        var decks = new List<PracticeDeck>();
        var decksDbSet = decks.BuildMockDbSet();
        decksDbSet.Setup(d => d.Add(It.IsAny<PracticeDeck>()))
            .Callback<PracticeDeck>(decks.Add);

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.Users).Returns(users.BuildMockDbSet().Object);
        context.Setup(x => x.PracticeDecks).Returns(decksDbSet.Object);
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var firstAdded = await DictationPracticeSeedData.SeedPersonalStarterDecksAsync(
            context.Object,
            NullLogger.Instance);

        Assert.Equal(4, firstAdded);
        Assert.Equal(3, decks.Count(d => d.OwnerStudentId == 101));
        Assert.Equal(1, decks.Count(d => d.OwnerStudentId == 102));
        Assert.All(decks, d =>
        {
            Assert.Equal("AiGenerated", d.Source);
            Assert.Equal("CustomGrammar", d.Category);
            Assert.True(d.IsPublished);
            Assert.NotEmpty(d.Items);
        });

        var secondAdded = await DictationPracticeSeedData.SeedPersonalStarterDecksAsync(
            context.Object,
            NullLogger.Instance);

        Assert.Equal(0, secondAdded);
        Assert.Equal(4, decks.Count);
    }

    [Fact]
    public async Task SeedPersonalStarterDecksAsync_SkipsUnknownStudentEmailsGracefully()
    {
        var users = new List<User>();
        var decks = new List<PracticeDeck>();
        var decksDbSet = decks.BuildMockDbSet();
        decksDbSet.Setup(d => d.Add(It.IsAny<PracticeDeck>())).Callback<PracticeDeck>(decks.Add);

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.Users).Returns(users.BuildMockDbSet().Object);
        context.Setup(x => x.PracticeDecks).Returns(decksDbSet.Object);

        var added = await DictationPracticeSeedData.SeedPersonalStarterDecksAsync(
            context.Object,
            NullLogger.Instance);

        Assert.Equal(0, added);
        Assert.Empty(decks);
    }
}
