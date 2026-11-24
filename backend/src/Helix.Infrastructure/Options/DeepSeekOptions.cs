namespace Helix.Infrastructure.Options;

/// <summary>
/// Settings for the DeepSeek chat API, used by the question catalog (extraction, generation, completion, quality
/// review), the placement feedback summary and the assignment AI feedback for Mentors (question explanations, essay
/// evaluation) when <c>Ai:Provider</c> is DeepSeek (the default).
/// </summary>
public sealed class DeepSeekOptions
{
    public const string SectionName = "DeepSeek";

    public string ApiKey { get; set; } = string.Empty;

    /// <summary>
    /// Model id sent to the API. DeepSeek's documentation names the current Flash model "deepseek-flash" (served by
    /// DeepSeek-V4.1-Flash); the older "deepseek-v4-flash" is still accepted but retired. A model id that the endpoint
    /// does not know is reported as CATALOG_AI_MODEL_UNAVAILABLE.
    /// </summary>
    public string Model { get; set; } = "deepseek-flash";

    /// <summary>
    /// Base address of an OpenAI-compatible endpoint; "/chat/completions" is appended. Must be https (http is only
    /// accepted for localhost, for local test servers) because the API key is sent to this address.
    /// </summary>
    public string BaseUrl { get; set; } = "https://api.deepseek.com";

    public int TimeoutSeconds { get; set; } = 60;

    /// <summary>
    /// Time allowed for one question-generation or completion request. The larger of this value and
    /// <see cref="TimeoutSeconds"/> applies, capped at 180 seconds.
    /// </summary>
    public int GenerationTimeoutSeconds { get; set; } = 120;

    /// <summary>
    /// Output cap for extraction, generation and completion. Reasoning tokens count against it, so it leaves room for a
    /// long thinking phase. Quality review and the placement summary use at most 16000.
    /// </summary>
    public int MaxOutputTokens { get; set; } = 32000;

    /// <summary>Extraction mostly copies text, and thinking dominated its request time on the previous provider.</summary>
    public bool ExtractThinking { get; set; } = false;
    public bool GenerateThinking { get; set; } = true;

    /// <summary>Completing an answer means solving the question independently before comparing it with the source key.</summary>
    public bool CompleteThinking { get; set; } = true;

    public bool ReviewThinking { get; set; } = false;
    public bool FeedbackThinking { get; set; } = false;
    /// <summary>Thinking for the AI practice questions. Off: a student is waiting for five short questions.</summary>
    public bool PracticeThinking { get; set; } = false;

    /// <summary>
    /// Writing a listening quiz. Off by default: the student is waiting for the video to start, and the questions are
    /// checked against the transcript and reviewed in a second call anyway.
    /// </summary>
    public bool ListeningThinking { get; set; } = false;

    /// <summary>
    /// When reasoning is off, also send <c>reasoning_effort: "none"</c>. Some OpenAI-compatible gateways ignore the
    /// <c>thinking</c> switch and still spend thousands of reasoning tokens (slow and prone to timeouts), but honour this
    /// field. Turn it off only if a gateway rejects the field.
    /// </summary>
    public bool SendReasoningEffortNone { get; set; } = true;

    /// <summary>
    /// How many times a request is repeated after a transient failure (HTTP 429, 5xx or a dropped connection).
    /// Insufficient balance, denied access and malformed requests are never repeated. 0 disables retries; the maximum is 3.
    /// </summary>
    public int TransientRetryCount { get; set; } = 2;

    /// <summary>Base wait before a repeated request, multiplied by the attempt number.</summary>
    public int TransientRetryDelayMilliseconds { get; set; } = 2000;

    /// <summary>
    /// How many batches of a large quality check (eight questions each) are reviewed at the same time. Each batch needs two
    /// model calls in a row, so running three at once cuts a 24-question check to about a third of the time. 1 keeps them
    /// one after another; the maximum is 8.
    /// </summary>
    public int ReviewConcurrency { get; set; } = 3;
}
