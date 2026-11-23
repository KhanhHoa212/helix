using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.Commands.CreateCustomPracticeDeck;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.DictationPractice;

public class CreateCustomPracticeDeckCommandHandlerTests
{
    [Fact]
    public async Task Handle_ValidCustomDeck_PersistsRealPracticeDeckAndReturnsDetail()
    {
        var decks = new List<PracticeDeck>();
        var decksDbSet = decks.BuildMockDbSet();
        decksDbSet.Setup(x => x.Add(It.IsAny<PracticeDeck>()))
            .Callback<PracticeDeck>(d =>
            {
                d.Id = 777;
                var idx = 1;
                foreach (var item in d.Items)
                {
                    item.Id = 9000 + idx++;
                    item.DeckId = d.Id;
                }
                decks.Add(d);
            });

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(decksDbSet.Object);
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("15");

        var handler = new CreateCustomPracticeDeckCommandHandler(context.Object, currentUser.Object);

        var result = await handler.Handle(
            new CreateCustomPracticeDeckCommand(
                Title: "My Irregular Verbs",
                CefrLevel: "B1",
                Items:
                [
                    new CustomDeckItemInput("She bought a fresh coffee before work.", "Cô ấy đã mua một ly cà phê trước giờ làm."),
                    new CustomDeckItemInput("They spoke English confidently during the meeting.", null)
                ]),
            CancellationToken.None);

        Assert.Equal(777, result.Id);
        Assert.Equal("CustomGrammar", result.Category);
        Assert.Equal("AiGenerated", result.Source);
        Assert.Equal("B1", result.CefrLevel);
        Assert.Equal(2, result.Items.Count);
        Assert.Contains(result.Items[0].FocusWords, w => w.Word == "bought");
        Assert.Single(decks);
        Assert.Equal(15, decks[0].OwnerStudentId);
    }

    [Fact]
    public async Task Handle_UnauthenticatedUser_ThrowsUnauthorizedAccessException()
    {
        var context = new Mock<IApplicationDbContext>();
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(false);

        var handler = new CreateCustomPracticeDeckCommandHandler(context.Object, currentUser.Object);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            handler.Handle(
                new CreateCustomPracticeDeckCommand("Test", "A2", [new CustomDeckItemInput("Hello world.")]),
                CancellationToken.None));
    }
}
