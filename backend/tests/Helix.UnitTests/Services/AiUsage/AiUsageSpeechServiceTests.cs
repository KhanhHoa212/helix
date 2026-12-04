using System.Net;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Helix.UnitTests.Features.AiPractice;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services.AiUsage;

/// <summary>A speech service that is switched off, or given nothing to do, never reached the provider: it is not usage.</summary>
public class AiUsageSpeechServiceTests
{
    private sealed class FailingHandler : HttpMessageHandler
    {
        public int Calls;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError));
        }
    }

    private static HttpClient Http(FailingHandler handler, bool withBase = true) =>
        new(handler) { BaseAddress = withBase ? new Uri("http://localhost:5051/") : null };

    private static PronunciationSpeechSynthesisService Synthesis(
        AiUsageTestKit kit, FailingHandler handler, bool enabled = true) =>
        new(Http(handler), Options.Create(new PronunciationServiceOptions { Enabled = enabled }),
            NullLogger<PronunciationSpeechSynthesisService>.Instance, kit.Tracker);

    private static PronunciationAssessmentService Assessment(AiUsageTestKit kit, FailingHandler handler, bool enabled = true) =>
        new(Http(handler), Options.Create(new PronunciationServiceOptions { Enabled = enabled }),
            PronunciationServiceCircuitTests.Create(new TestClock()),
            NullLogger<PronunciationAssessmentService>.Instance, kit.Tracker);

    [Fact]
    public async Task Synthesize_ServiceDisabled_ReturnsNullAndTracksNothing()
    {
        var kit = new AiUsageTestKit();
        var handler = new FailingHandler();

        var result = await Synthesis(kit, handler, enabled: false).SynthesizeAsync(new SpeechSynthesisRequest("hello"));

        Assert.Null(result);
        Assert.Empty(kit.Drain());
        Assert.Equal(0, handler.Calls);
    }

    [Fact]
    public async Task Synthesize_EmptyText_ReturnsNullAndTracksNothing()
    {
        var kit = new AiUsageTestKit();

        var result = await Synthesis(kit, new FailingHandler()).SynthesizeAsync(new SpeechSynthesisRequest("  "));

        Assert.Null(result);
        Assert.Empty(kit.Drain());
    }

    [Fact]
    public async Task Synthesize_ServiceAnswersWithError_StillTracksAFailedOperation()
    {
        var kit = new AiUsageTestKit();

        var result = await Synthesis(kit, new FailingHandler()).SynthesizeAsync(new SpeechSynthesisRequest("hello"));

        Assert.Null(result);
        Assert.Equal(Helix.Domain.Enums.AiUsageOutcome.Failed, kit.Single().Outcome);
    }

    [Fact]
    public async Task Warmup_ServiceDisabled_ReturnsFalseAndTracksNothing()
    {
        var kit = new AiUsageTestKit();

        var result = await Synthesis(kit, new FailingHandler(), enabled: false)
            .WarmupAsync([new SpeechSynthesisRequest("hello")]);

        Assert.False(result);
        Assert.Empty(kit.Drain());
    }

    [Fact]
    public async Task Warmup_NoItems_ReturnsFalseAndTracksNothing()
    {
        var kit = new AiUsageTestKit();

        var result = await Synthesis(kit, new FailingHandler()).WarmupAsync([]);

        Assert.False(result);
        Assert.Empty(kit.Drain());
    }

    [Fact]
    public async Task Assess_ServiceDisabled_ReturnsNullAndTracksNothing()
    {
        var kit = new AiUsageTestKit();

        var result = await Assessment(kit, new FailingHandler(), enabled: false)
            .AssessAsync([1, 2, 3], "a.webm", "audio/webm", "hello");

        Assert.Null(result);
        Assert.Empty(kit.Drain());
    }

    [Fact]
    public async Task Assess_EmptyAudio_ReturnsNullAndTracksNothing()
    {
        var kit = new AiUsageTestKit();

        var result = await Assessment(kit, new FailingHandler()).AssessAsync([], "a.webm", "audio/webm", "hello");

        Assert.Null(result);
        Assert.Empty(kit.Drain());
    }

    [Fact]
    public async Task Assess_BlankTarget_ReturnsNullAndTracksNothing()
    {
        var kit = new AiUsageTestKit();

        var result = await Assessment(kit, new FailingHandler()).AssessAsync([1, 2, 3], "a.webm", "audio/webm", "  ");

        Assert.Null(result);
        Assert.Empty(kit.Drain());
    }
}
