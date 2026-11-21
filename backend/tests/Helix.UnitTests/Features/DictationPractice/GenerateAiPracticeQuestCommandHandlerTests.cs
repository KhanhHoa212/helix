using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.DictationPractice.Commands.GenerateAiPracticeQuest;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Domain.Entities;
using MediatR;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.DictationPractice;

public class GenerateAiPracticeQuestCommandHandlerTests
{
    [Fact]
    public async Task Handle_ValidTopic_PersistsPrivateAiDeckAndReturnsDetail()
    {
        var decks = new List<PracticeDeck>();
        var decksDbSet = decks.BuildMockDbSet();
        decksDbSet.Setup(x => x.Add(It.IsAny<PracticeDeck>()))
            .Callback<PracticeDeck>(d =>
            {
                d.Id = 77;
                decks.Add(d);
            });

        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.PracticeDecks).Returns(decksDbSet.Object);
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.IsAuthenticated).Returns(true);
        currentUser.Setup(x => x.UserId).Returns("10");

        var sender = new Mock<ISender>();
        sender.Setup(x => x.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto(
                EffectiveCefrLevel: "B1",
                EffectiveCourseLevel: "Elementary",
                LearningGoals: ["Career"],
                DeviceAvailability: ["Laptop"],
                StrongestSkill: null,
                WeakestSkill: new SkillHighlightDto(1, "Listening", 58),
                ActiveWeaknesses: ["Linking sounds"],
                LastMentorFeedback: null));

        var generatedResult = new GeneratedDictationDeckResult(
            Title: "Tech Job Interview",
            Description: "Practice confident job interview answers.",
            TopicTag: "Interview",
            Items:
            [
                new(
                    EnglishText: "I collaborated closely with designers to launch our mobile app.",
                    VietnameseMeaning: "Tôi đã phối hợp chặt chẽ với các nhà thiết kế để ra mắt ứng dụng di động.",
                    IpaTranscription: "/aɪ kəˈlæbəreɪtɪd ˈkloʊsli wɪð dɪˈzaɪnərz/",
                    GrammarNote: "Use 'collaborate with' + person.",
                    FocusWords: [new FocusWordDto("collaborated", "/kəˈlæbəreɪtɪd/", "đã phối hợp")])
            ]);

        var aiService = new Mock<IAiPersonalizationService>();
        aiService.Setup(x => x.GenerateDictationDeckAsync(
                It.IsAny<StudentAiContextSummaryDto>(),
                "Job Interview",
                "B1",
                5,
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(generatedResult);

        var handler = new GenerateAiPracticeQuestCommandHandler(
            context.Object,
            currentUser.Object,
            aiService.Object,
            sender.Object);

        var result = await handler.Handle(
            new GenerateAiPracticeQuestCommand("Job Interview", "B1", "Work", 5),
            CancellationToken.None);

        Assert.Equal(77, result.Id);
        Assert.Equal("AiGenerated", result.Source);
        Assert.Equal("B1", result.CefrLevel);
        Assert.Equal("Work", result.Category);
        Assert.Single(result.Items);
        Assert.Single(decks);
        Assert.Equal(10, decks[0].OwnerStudentId);
    }

    [Theory]
    [InlineData("", "A2", 6, false)]
    [InlineData("Travel", "Z9", 6, false)]
    [InlineData("Travel", "A2", 2, false)]
    [InlineData("Travel", "B1", 6, true)]
    public void Validator_EnforcesConstraints(string topic, string cefr, int count, bool expectedValid)
    {
        var validator = new GenerateAiPracticeQuestCommandValidator();
        var result = validator.Validate(new GenerateAiPracticeQuestCommand(topic, cefr, "Travel", count));
        Assert.Equal(expectedValid, result.IsValid);
    }
}
