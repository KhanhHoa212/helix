using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.SubmitShadowingAttempt;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetShadowingProgress;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class ShadowingTests
{
    private const string Sentence = "Would you like that for here or to go?";

    private static PronunciationAssessmentResult Gop(string text, double overall, double completeness = 100) => new(
        text, overall, 90, completeness, 3.2, 2.4,
        text.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(w => new PronunciationWordResult(
                w.Trim('?', ',').ToUpperInvariant(), overall, "correct", [new("t", overall, "correct")]))
            .ToList());

    private static (SubmitShadowingAttemptCommandHandler Handler, List<ShadowingAttempt> Saved, Mock<IPronunciationAssessmentService> Gop)
        Create(PronunciationAssessmentResult? result)
    {
        var saved = new List<ShadowingAttempt>();
        var set = saved.BuildMockDbSet();
        set.Setup(s => s.Add(It.IsAny<ShadowingAttempt>())).Callback<ShadowingAttempt>(saved.Add);

        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.ShadowingAttempts).Returns(set.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 15, 12, 0, 0, DateTimeKind.Utc));
        var gop = new Mock<IPronunciationAssessmentService>();
        gop.Setup(g => g.AssessAsync(It.IsAny<byte[]>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(result);
        return (new SubmitShadowingAttemptCommandHandler(context.Object, user.Object, clock.Object, gop.Object), saved, gop);
    }

    private static SubmitShadowingAttemptCommand Attempt(
        string text = Sentence, string? lesson = "cafe", string? segment = "cafe-seg-4", int number = 1) =>
        new(text, lesson, segment, number, new MemoryStream(Encoding.UTF8.GetBytes("audio")), "a.webm", "audio/webm", 5);

    [Fact]
    public async Task Attempt_IsScoredAgainstTheExactSentence_AndKept()
    {
        var (handler, saved, gop) = Create(Gop(Sentence, 82));

        var result = await handler.Handle(Attempt(number: 2), CancellationToken.None);

        gop.Verify(g => g.AssessAsync(It.IsAny<byte[]>(), "a.webm", "audio/webm", Sentence, It.IsAny<CancellationToken>()));
        Assert.True(result.Passed);
        Assert.Equal(82, result.Scores.OverallScore);
        Assert.Equal(["would", "you", "like", "that", "for", "here", "or", "to", "go"], result.Words.Select(w => w.Word.ToLowerInvariant()));

        var row = Assert.Single(saved);
        Assert.Equal((10L, "cafe", "cafe-seg-4", 2, 82, true), (row.StudentId, row.LessonId, row.SegmentId, row.AttemptNumber, row.OverallScore, row.Passed));
    }

    [Theory]
    [InlineData(59, 100, false)]
    [InlineData(60, 100, true)]
    [InlineData(90, 79, false)]
    [InlineData(90, 80, true)]
    public async Task Pass_NeedsBothTheOverallAndTheCompletenessScore(double overall, double completeness, bool expected)
    {
        var (handler, _, _) = Create(Gop(Sentence, overall, completeness));

        var result = await handler.Handle(Attempt(), CancellationToken.None);

        Assert.Equal(expected, result.Passed);
    }

    [Fact]
    public async Task WithoutALesson_TheTryIsScoredButNotKept()
    {
        var (handler, saved, _) = Create(Gop(Sentence, 82));

        await handler.Handle(Attempt(lesson: null, segment: null), CancellationToken.None);

        Assert.Empty(saved);
    }

    [Fact]
    public async Task ScoringServiceUnavailable_IsReportedAsAConflict_AndNothingIsKept()
    {
        var (handler, saved, _) = Create(result: null);

        var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(Attempt(), CancellationToken.None));

        Assert.Equal("PRONUNCIATION_UNAVAILABLE", error.Code);
        Assert.Empty(saved);
    }

    [Fact]
    public void Validator_RejectsLongSentencesAndMissingAudio()
    {
        var validator = new SubmitShadowingAttemptCommandValidator();
        var tooLong = string.Join(' ', Enumerable.Repeat("word", ShadowingRules.MaxWords + 1));

        Assert.True(validator.Validate(Attempt()).IsValid);
        Assert.False(validator.Validate(Attempt(text: tooLong)).IsValid);
        Assert.False(validator.Validate(Attempt(text: " ")).IsValid);
        Assert.False(validator.Validate(Attempt() with { AudioStream = null, AudioFileSize = null }).IsValid);
    }

    [Fact]
    public async Task Progress_KeepsTheBestScorePerSentence_ForTheStudentOnly()
    {
        var at = new DateTimeOffset(2026, 11, 15, 10, 0, 0, TimeSpan.Zero);
        ShadowingAttempt Row(long student, string segment, int score, bool passed) => new()
        {
            StudentId = student, LessonId = "cafe", SegmentId = segment, AttemptNumber = 1,
            OverallScore = score, CompletenessScore = 100, Passed = passed, CreatedAt = at
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.ShadowingAttempts).Returns(new List<ShadowingAttempt>
        {
            Row(10, "seg-1", 50, false), Row(10, "seg-1", 74, true), Row(10, "seg-2", 40, false), Row(99, "seg-1", 100, true)
        }.BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");

        var progress = await new GetShadowingProgressQueryHandler(context.Object, user.Object)
            .Handle(new GetShadowingProgressQuery(), CancellationToken.None);

        var first = progress.Single(p => p.SegmentId == "seg-1");
        Assert.Equal((74, true, 2), (first.BestScore, first.Passed, first.Attempts));
        var second = progress.Single(p => p.SegmentId == "seg-2");
        Assert.Equal((40, false, 1), (second.BestScore, second.Passed, second.Attempts));
        Assert.Equal(2, progress.Count);
    }
}
