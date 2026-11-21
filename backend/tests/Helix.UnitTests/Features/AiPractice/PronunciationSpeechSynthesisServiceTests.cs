using System.Net;
using System.Net.Http.Headers;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace Helix.UnitTests.Features.AiPractice;

public sealed class PronunciationSpeechSynthesisServiceTests
{
    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        public List<string?> Bodies { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request);
            Bodies.Add(request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken));
            return respond(request);
        }
    }

    private static (PronunciationSpeechSynthesisService Service, StubHandler Handler) Create(
        Func<HttpRequestMessage, HttpResponseMessage> respond,
        bool enabled = true,
        bool withBaseAddress = true)
    {
        var handler = new StubHandler(respond);
        var client = new HttpClient(handler);
        if (withBaseAddress)
            client.BaseAddress = new Uri("http://localhost:5051/");
        var service = new PronunciationSpeechSynthesisService(
            client,
            Microsoft.Extensions.Options.Options.Create(new PronunciationServiceOptions { Enabled = enabled }),
            NullLogger<PronunciationSpeechSynthesisService>.Instance);
        return (service, handler);
    }

    private static HttpResponseMessage Mp3(byte[] bytes)
    {
        var response = new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) };
        response.Content.Headers.ContentType = new MediaTypeHeaderValue("audio/mpeg");
        response.Headers.CacheControl = CacheControlHeaderValue.Parse("public, max-age=86400, immutable");
        return response;
    }

    [Fact]
    public async Task Synthesize_ForwardsTheVoiceAndPassesTheAudioThrough()
    {
        var (service, handler) = Create(_ => Mp3([1, 2, 3]));

        await using var audio = await service.SynthesizeAsync(
            new SpeechSynthesisRequest("  Hi, how are you? ", "en-US-AvaMultilingualNeural", "-6%"));

        Assert.NotNull(audio);
        Assert.Equal("audio/mpeg", audio.ContentType);
        Assert.Contains("max-age=86400", audio.CacheControl);
        using var copy = new MemoryStream();
        await audio.Content.CopyToAsync(copy);
        Assert.Equal(new byte[] { 1, 2, 3 }, copy.ToArray());

        var uri = Assert.Single(handler.Requests).RequestUri!;
        Assert.Equal("/api/v1/tts/synthesize", uri.AbsolutePath);
        Assert.Equal(
            "?text=Hi%2C%20how%20are%20you%3F&voice=en-US-AvaMultilingualNeural&rate=-6%25",
            uri.Query);
    }

    [Fact]
    public async Task Synthesize_ReturnsNullWhenTheServiceFails()
    {
        var (badGateway, _) = Create(_ => new HttpResponseMessage(HttpStatusCode.BadGateway));
        Assert.Null(await badGateway.SynthesizeAsync(new SpeechSynthesisRequest("Hello")));

        var (unreachable, _) = Create(_ => throw new HttpRequestException("refused"));
        Assert.Null(await unreachable.SynthesizeAsync(new SpeechSynthesisRequest("Hello")));
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Synthesize_SkipsTheNetworkWhenDisabledOrNotConfigured(bool enabled, bool withBaseAddress)
    {
        var (service, handler) = Create(_ => Mp3([1]), enabled, withBaseAddress);

        Assert.Null(await service.SynthesizeAsync(new SpeechSynthesisRequest("Hello")));
        Assert.False(await service.WarmupAsync([new SpeechSynthesisRequest("Hello")]));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Warmup_PostsTheItemsInTheServiceFormat()
    {
        var (service, handler) = Create(_ => new HttpResponseMessage(HttpStatusCode.OK));

        Assert.True(await service.WarmupAsync([new SpeechSynthesisRequest("One second...", "en-GB-RyanNeural", "+0%")]));

        var request = Assert.Single(handler.Requests);
        Assert.Equal("/api/v1/tts/warmup", request.RequestUri!.AbsolutePath);
        Assert.Equal(
            "{\"items\":[{\"text\":\"One second...\",\"voice\":\"en-GB-RyanNeural\",\"rate\":\"\\u002B0%\",\"pitch\":null}]}",
            handler.Bodies.Single());
    }
}

public sealed class PronunciationServiceOptionsTests
{
    [Theory]
    [InlineData("http://127.0.0.1:5051", "http://127.0.0.1:5051/")]
    [InlineData("127.0.0.1:5051", "http://127.0.0.1:5051/")]
    [InlineData("localhost:5051/", "http://localhost:5051/")]
    [InlineData(" https://helix-pronunciation.azurewebsites.net/ ", "https://helix-pronunciation.azurewebsites.net/")]
    public void ResolveBaseAddress_AcceptsAddressesWithOrWithoutScheme(string configured, string expected)
    {
        var options = new PronunciationServiceOptions { BaseUrl = configured };
        Assert.Equal(expected, options.ResolveBaseAddress()?.ToString());
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("ftp://127.0.0.1:5051")]
    [InlineData("http://")]
    public void ResolveBaseAddress_ReturnsNullForUnusableValues(string configured)
    {
        Assert.Null(new PronunciationServiceOptions { BaseUrl = configured }.ResolveBaseAddress());
    }
}
