using Amazon.Runtime;
using Amazon.S3;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using System.Text;
using System.Text.Json;

// Explicit, small provider checks. No database input, user documents, API startup or seeding.
var envIndex = Array.IndexOf(args, "--env-file");
if (envIndex < 0 || envIndex + 1 >= args.Length || !args.Any(a => a is "--storage" or "--ai"))
{
    Console.Error.WriteLine("Usage: --env-file <backend/.env> [--storage] [--ai]. Only synthetic English fixtures are sent.");
    return 2;
}
if (!File.Exists(args[envIndex + 1]))
{
    Console.Error.WriteLine("Configuration file not found.");
    return 2;
}
try
{
var values = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
foreach (var line in File.ReadLines(args[envIndex + 1]))
{
    var split = line.IndexOf('=');
    if (split <= 0) continue;
    var key = line[..split].Trim();
    if (!new[] { "Gemini__", "DeepSeek__", "Ai__", "R2__" }.Any(prefix => key.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))) continue;
    values[key.Replace("__", ":")] = line[(split + 1)..].Trim().Trim('"', '\'');
}
var config = new ConfigurationBuilder().AddInMemoryCollection(values).AddEnvironmentVariables().Build();
var results = new List<object>();
var failed = false;
var skipped = false;
const string sourceText = "The present continuous describes an action happening now. We form it with am, is or are and a verb ending in -ing.\n" +
    "Question: Look! Sara ____ a book now.\nA. is reading\nB. read\nC. reads\nD. reading\nAnswer: A. is reading";

if (args.Contains("--storage"))
{
    var settings = config.GetSection("R2").Get<R2Options>() ?? new();
    if (new[] { settings.AccessKeyId, settings.SecretAccessKey, settings.Endpoint, settings.BucketName }.Any(string.IsNullOrWhiteSpace))
    {
        skipped = true;
        results.Add(new { Check = "R2", Status = "Skipped", Reason = "R2_CONFIGURATION_MISSING" });
    }
    else
    {
        var key = $"uploads/catalog-provider-smoke/{Guid.NewGuid():N}/grammar.txt";
        using var s3 = new AmazonS3Client(new BasicAWSCredentials(settings.AccessKeyId, settings.SecretAccessKey),
            new AmazonS3Config { ServiceURL = settings.Endpoint, ForcePathStyle = true, Timeout = TimeSpan.FromSeconds(30), MaxErrorRetry = 0 });
        var storage = new CloudflareR2StorageService(s3, Options.Create(settings), NullLogger<CloudflareR2StorageService>.Instance);
        bool uploaded = false, downloadMatches = false, signedReadMatches = false, cleaned = false;
        string? error = null;
        try
        {
            var bytes = Encoding.UTF8.GetBytes(sourceText);
            var parsed = new CatalogDocumentReader().Read(bytes, "grammar.txt", default);
            if (parsed.Segments.Count == 0) throw new InvalidOperationException("EMPTY_FIXTURE");
            using var uploadDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            await storage.UploadDocumentAtKeyAsync(new MemoryStream(bytes), "grammar.txt", "text/plain", key, uploadDeadline.Token);
            uploaded = true;
            using var downloaded = await storage.DownloadFileAsync(key, uploadDeadline.Token);
            if (downloaded is not null)
            {
                using var reader = new StreamReader(downloaded);
                downloadMatches = await reader.ReadToEndAsync(uploadDeadline.Token) == sourceText;
            }
            var url = await storage.GetPresignedUrlAsync(key, TimeSpan.FromMinutes(2), uploadDeadline.Token);
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
            using var response = await http.GetAsync(url, uploadDeadline.Token);
            signedReadMatches = response.IsSuccessStatusCode && await response.Content.ReadAsStringAsync(uploadDeadline.Token) == sourceText;
        }
        catch (Exception ex) { error = ex.GetType().Name; }
        finally
        {
            // This exact random key is owned by this run; never list or delete a prefix/bucket.
            using var cleanupDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            try
            {
                cleaned = await storage.DeleteFileAsync(key, cleanupDeadline.Token);
                if (cleaned)
                {
                    using var remaining = await storage.DownloadFileAsync(key, cleanupDeadline.Token);
                    cleaned = remaining is null;
                }
            }
            catch { cleaned = false; }
        }
        var passed = uploaded && downloadMatches && signedReadMatches && cleaned && error is null;
        failed |= !passed;
        results.Add(new { Check = "R2", Status = passed ? "Passed" : "Failed", Uploaded = uploaded,
            DownloadMatches = downloadMatches, SignedReadMatches = signedReadMatches, CleanupConfirmed = cleaned, Error = error,
            CleanupKey = cleaned ? null : key });
    }
}

if (args.Contains("--ai"))
{
    // Catalog AI runs on the provider named by Ai__Provider: DeepSeek unless it says Gemini.
    var providerName = config["Ai:Provider"]?.Trim();
    var useGemini = string.Equals(providerName, "Gemini", StringComparison.OrdinalIgnoreCase);
    if (!string.IsNullOrEmpty(providerName) && !useGemini && !string.Equals(providerName, "DeepSeek", StringComparison.OrdinalIgnoreCase))
    {
        Console.Error.WriteLine("Ai__Provider must be DeepSeek or Gemini.");
        return 2;
    }
    var label = useGemini ? "Gemini" : "DeepSeek";
    var gemini = config.GetSection("Gemini").Get<GeminiOptions>() ?? new();
    var deepSeek = config.GetSection("DeepSeek").Get<DeepSeekOptions>() ?? new();
    var apiKey = useGemini ? gemini.ApiKey : deepSeek.ApiKey;
    var model = useGemini ? gemini.Model : deepSeek.Model;
    // Generation can reason before it answers, so the larger of the two budgets applies, as in the API.
    var timeoutSeconds = useGemini ? Math.Max(gemini.TimeoutSeconds, gemini.GenerationTimeoutSeconds) : Math.Max(deepSeek.TimeoutSeconds, deepSeek.GenerationTimeoutSeconds);
    if (string.IsNullOrWhiteSpace(apiKey))
    {
        skipped = true;
        results.Add(new { Check = label, Status = "Skipped", Reason = label.ToUpperInvariant() + "_API_KEY_MISSING", Model = model });
    }
    else
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(Math.Clamp(timeoutSeconds, 10, 180)) };
        ICatalogQuestionGenerator generator = useGemini
            ? new GeminiCatalogQuestionGenerator(http, Options.Create(gemini))
            : new DeepSeekCatalogQuestionGenerator(http, Options.Create(deepSeek));
        var lookups = new CatalogLookupDto([new(6, "Grammar", "Grammar", "Question")]);
        var sources = new[] { new CatalogGenerationSource(1, 1, "Synthetic test text", sourceText) };
        foreach (var mode in new[] { "ExtractQuestions", "GenerateQuestions" })
        {
            using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(190));
            var generated = await generator.GenerateAsync(new(mode, ["Grammar"], ["A2"], 1, "Return one single-choice question.", lookups, sources), deadline.Token);
            var question = generated.Proposals.FirstOrDefault()?.Question;
            var structurallyValid = generated.ErrorCode is null && question is not null && question.Options.Length >= 2 &&
                question.SkillCode == "Grammar" && question.SkillAreaId == 6 && generated.Proposals[0].References.Any(r =>
                    r.SegmentId == 1 && !string.IsNullOrWhiteSpace(r.Quote) && sourceText.Contains(r.Quote, StringComparison.Ordinal));
            var extractionMatches = mode != "ExtractQuestions" || question is not null && question.Prompt == "Look! Sara ____ a book now." &&
                question.Options.SingleOrDefault(o => o.IsCorrect)?.Content == "is reading";
            failed |= !structurallyValid || !extractionMatches;
            results.Add(new { Check = mode, Status = structurallyValid && extractionMatches ? "Passed" : "Failed", generated.Model,
                generated.PromptVersion, ProposalCount = generated.Proposals.Count, generated.ErrorCode, ExtractionMatches = extractionMatches });
        }
        using var reviewDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(190));
        ICatalogAiReviewer reviewer = useGemini
            ? new GeminiCatalogReviewer(http, Options.Create(gemini))
            : new DeepSeekCatalogReviewer(http, Options.Create(deepSeek));
        var review = await reviewer.ReviewAsync([new(1, "Look! Sara ____ a book now.", "Grammar", "A2",
            [new("A", "is reading"), new("B", "reads")], ["A"], "Look and now indicate an action happening at the moment; the subject Sara takes is reading.", sourceText)], reviewDeadline.Token);
        failed |= review.ExecutionStatus != "Succeeded" || review.Findings.Any(f => f.Code is "AI_ANSWER_DISAGREEMENT" or "AI_EXPLANATION_UNSUPPORTED");
        results.Add(new { Check = label + "Review", Status = review.ExecutionStatus, review.Model, review.ErrorCode,
            Findings = review.Findings.Select(f => f.Code).ToArray() });
    }
}
Console.WriteLine(JsonSerializer.Serialize(new { SyntheticFixturesOnly = true, NoDatabaseAccess = true, Results = results }, new JsonSerializerOptions { WriteIndented = true }));
return failed ? 1 : skipped ? 2 : 0;
}
catch (Exception ex)
{
    // Provider exception messages can include URLs/account metadata. Print only the type.
    Console.WriteLine(JsonSerializer.Serialize(new { SyntheticFixturesOnly=true, NoDatabaseAccess=true,
        Status="Failed", Error=ex.GetType().Name }));
    return 1;
}
