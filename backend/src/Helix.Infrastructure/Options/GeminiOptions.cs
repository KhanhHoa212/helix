namespace Helix.Infrastructure.Options;

public sealed class GeminiOptions
{
    public const string SectionName = "Gemini";

    private string? _fastModel;
    private string? _analysisModel;

    public string ApiKey { get; set; } = string.Empty;

    /// <summary>
    /// Default model, used for any role that has no model of its own (catalog generation and review,
    /// assignment feedback, and AI practice when <see cref="FastModel"/>/<see cref="AnalysisModel"/> are unset).
    /// </summary>
    public string Model { get; set; } = "gemini-2.5-flash";

    /// <summary>
    /// Upper bound for every Gemini request (HttpClient timeout). Session reports and workouts
    /// are generated in one larger call and may use most of it.
    /// </summary>
    public int TimeoutSeconds { get; set; } = 60;

    /// <summary>
    /// Time allowed for one AI question-generation request. Producing several questions with
    /// explanations takes much longer than a single quality check, so it has its own budget.
    /// The larger of this value and <see cref="TimeoutSeconds"/> applies, capped at 180 seconds.
    /// </summary>
    public int GenerationTimeoutSeconds { get; set; } = 120;

    /// <summary>
    /// Tokens the model may spend thinking before it answers when it extracts existing questions from a document.
    /// 0 turns thinking off, a positive number caps it and -1 leaves it to the provider. Extraction mostly copies text,
    /// and unbounded thinking was measured to dominate the request time.
    /// </summary>
    public int ExtractThinkingBudget { get; set; } = 0;

    /// <summary>
    /// Thinking budget when the model proposes new questions from a document. Same meaning as
    /// <see cref="ExtractThinkingBudget"/>. Both settings only apply to gemini-2.5-flash models.
    /// </summary>
    public int GenerateThinkingBudget { get; set; } = -1;

    /// <summary>
    /// Thinking budget when the model completes missing answers, Vietnamese explanations,
    /// and CEFR levels for extracted questions. Defaults to -1 (provider default thinking).
    /// </summary>
    public int CompleteThinkingBudget { get; set; } = -1;

    /// <summary>
    /// How many times a catalog completion request is repeated after a transient provider failure (HTTP 5xx, a
    /// per-minute rate limit or a dropped connection). Daily quota exhaustion and client errors are never repeated.
    /// The retries share the request's overall time budget. 0 disables them; the maximum is 3.
    /// </summary>
    public int TransientRetryCount { get; set; } = 2;

    /// <summary>
    /// Base wait before a repeated completion request, multiplied by the attempt number (2 s, then 4 s by default).
    /// </summary>
    public int TransientRetryDelayMilliseconds { get; set; } = 2000;

    /// <summary>
    /// How many batches of a large quality check (eight questions each) are reviewed at the same time. 1 keeps them one
    /// after another, which is gentler on a rate-limited plan; the maximum is 8.
    /// </summary>
    // Review batches of one check run at the same time; each batch is two AI requests, so one at a time made approving
    // 20 questions wait for six requests in a row.
    public int ReviewConcurrency { get; set; } = 4;

    /// <summary>
    /// Timeout for one roleplay turn attempt. A turn that hangs is cut here and retried once,
    /// so the learner is never left waiting for the full <see cref="TimeoutSeconds"/>.
    /// </summary>
    public int TurnTimeoutSeconds { get; set; } = 20;

    /// <summary>
    /// When a roleplay turn has produced no reply after this many seconds, a second identical request
    /// is sent in parallel and whichever answers first is used (the other is cancelled). This cuts the
    /// slow tail of Gemini latency for the price of an extra request on those few turns only.
    /// 0 turns hedging off (a second attempt is then only a retry after a failure).
    /// </summary>
    public int TurnHedgeDelaySeconds { get; set; } = 7;

    /// <summary>
    /// Model for the second attempt of a roleplay turn (the retry after a failure, or the hedge).
    /// Overload ("high demand" 503s, hung requests) and free-tier daily quotas are per model, so a
    /// different model usually answers when the first one cannot. Empty = <see cref="FastModel"/>.
    /// </summary>
    public string? TurnFallbackModel { get; set; }

    /// <summary>Model for live roleplay turns (latency sensitive). Falls back to <see cref="Model"/>.</summary>
    public string FastModel
    {
        get => string.IsNullOrWhiteSpace(_fastModel) ? Model : _fastModel;
        set => _fastModel = value;
    }

    /// <summary>Model for session reports and workouts. Falls back to <see cref="Model"/>.</summary>
    public string AnalysisModel
    {
        get => string.IsNullOrWhiteSpace(_analysisModel) ? Model : _analysisModel;
        set => _analysisModel = value;
    }

    /// <summary>
    /// Model that reads exercise files into questions. Extraction mostly copies text, so a fast model keeps imports
    /// quick without changing accuracy. Empty = <see cref="Model"/>.
    /// </summary>
    public string? ExtractModel { get; set; }

    /// <summary>
    /// Comma-separated models tried in order when the extraction model is out of quota or overloaded, so an import
    /// still finishes on a free or busy plan. Empty = no fallback.
    /// </summary>
    public string? FallbackModels { get; set; }

    /// <summary>
    /// Dedicated API key for assignment feedback generation if configured separately from main ApiKey.
    /// </summary>
    public string? FeedbackApiKey { get; set; }

    /// <summary>
    /// Dedicated model for assignment feedback generation (e.g. gemini-2.5-flash or gemini-2.5-pro).
    /// Defaults to Model if null or empty.
    /// </summary>
    public string? FeedbackModel { get; set; }

    /// <summary>
    /// Model for the student's proficiency review (per-skill tutor assessment). Chosen on 2026-11-24 by a benchmark on a synthetic
    /// student: it named the specific language points best; with a low thinking level it answered in about 11 to 12 seconds, and the
    /// review is written once per change of evidence and then stored.
    /// </summary>
    public string ProficiencyModel { get; set; } = "gemini-3.8-flash";

    /// <summary>Asked once when <see cref="ProficiencyModel"/> fails (error status, overload, timeout). Empty = no second model.</summary>
    public string? ProficiencyFallbackModel { get; set; } = "gemini-3.5-flash";

    /// <summary>Thinking level for the proficiency review ("low" or "high"; empty = the model's default, about 2 to 3 times slower).</summary>
    public string? ProficiencyThinkingLevel { get; set; } = "low";

    /// <summary>Request timeout for the proficiency review, per model attempt.</summary>
    public int ProficiencyTimeoutSeconds { get; set; } = 45;
}
