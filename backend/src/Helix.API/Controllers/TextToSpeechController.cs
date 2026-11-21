using System.ComponentModel.DataAnnotations;
using Helix.Application.Contracts.Services;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

/// <summary>
/// The AI Speaking voice. Passes text-to-speech through to pronunciation-service (Edge neural voices),
/// so the frontend reaches it on the backend's own origin. Any failure answers 503/502 quickly, and the
/// browser then speaks with its own voice.
/// </summary>
/// <remarks>
/// Anonymous on purpose: the audio is loaded by an &lt;audio&gt; element, which cannot send the bearer
/// token. It only turns short English text into speech, is capped per client IP and per request.
/// </remarks>
[ApiController]
[Route("api/tts")]
[AllowAnonymous]
[EnableRateLimiting(RateLimitingPolicies.TextToSpeech)]
public sealed class TextToSpeechController : ControllerBase
{
    private const int MaxTextLength = 2000;

    private readonly ISpeechSynthesisService _speech;

    public TextToSpeechController(ISpeechSynthesisService speech)
    {
        _speech = speech;
    }

    [HttpGet("synthesize")]
    public async Task<IActionResult> Synthesize(
        [FromQuery, Required, StringLength(MaxTextLength)] string text,
        [FromQuery, StringLength(100)] string? voice = null,
        [FromQuery, StringLength(10)] string? rate = null,
        [FromQuery, StringLength(10)] string? pitch = null,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(text))
            return BadRequest();

        var audio = await _speech.SynthesizeAsync(
            new SpeechSynthesisRequest(text, voice, rate, pitch), cancellationToken);
        if (audio is null)
            return StatusCode(StatusCodes.Status503ServiceUnavailable);

        HttpContext.Response.RegisterForDisposeAsync(audio);
        if (!string.IsNullOrEmpty(audio.CacheControl))
            Response.Headers.CacheControl = audio.CacheControl;
        // Stops proxies in front of the app from holding the audio back until it is complete.
        Response.Headers["X-Accel-Buffering"] = "no";
        return File(audio.Content, audio.ContentType);
    }

    [HttpPost("warmup")]
    public async Task<IActionResult> Warmup(
        [FromBody] TextToSpeechWarmupRequest request,
        CancellationToken cancellationToken)
    {
        var items = request.Items
            .Where(i => !string.IsNullOrWhiteSpace(i.Text))
            .Select(i => new SpeechSynthesisRequest(i.Text, i.Voice, i.Rate, i.Pitch))
            .ToList();
        if (items.Count == 0)
            return BadRequest();

        return await _speech.WarmupAsync(items, cancellationToken)
            ? NoContent()
            : StatusCode(StatusCodes.Status503ServiceUnavailable);
    }
}

public sealed class TextToSpeechWarmupRequest
{
    [Required, MaxLength(20)]
    public List<TextToSpeechWarmupItem> Items { get; set; } = [];
}

public sealed class TextToSpeechWarmupItem
{
    [Required, StringLength(2000)]
    public string Text { get; set; } = string.Empty;

    [StringLength(100)]
    public string? Voice { get; set; }

    [StringLength(10)]
    public string? Rate { get; set; }

    [StringLength(10)]
    public string? Pitch { get; set; }
}
