using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;
using Helix.SelfStudyAiGate;

// The "AI gate" of docs/development/self-study-plan.md: Gemini writes trial Grammar and Vocabulary questions, the gate of
// section 4.4 judges them, and the pass rate, the waiting time and the number of calls are measured. Nothing is written to
// any database: the two banks come from a read-only export (--bank), and only self-study content is sent to the model.
//
// dotnet run --project backend/tools/Helix.SelfStudyAiGate -- --bank bank.jsonl --env backend/.env --out results
//     [--levels PreA1,A1,A2,B1,B2] [--skills Grammar,Vocabulary] [--batches 2] [--batch-size 5] [--seed 20261127] [--unwrap yes]
// dotnet run --project backend/tools/Helix.SelfStudyAiGate -- --replay results --env backend/.env --out replayed [--unwrap yes]
//     (reviews again only the batches whose review could not run; see Replay.cs)
// dotnet run --project backend/tools/Helix.SelfStudyAiGate -- --self-check    (no network, no quota)

// Slice 2.0, with the application's own writer, gate, reviewer and judge (AppPipeline.cs):
// dotnet run --project backend/tools/Helix.SelfStudyAiGate -- --judge-saved <run>/candidates.jsonl --env backend/.env --out judged
//     [--clear 15,48] [--unsure 23,40] [--judge-model <name>]
// dotnet run --project backend/tools/Helix.SelfStudyAiGate -- --app-run --bank bank.jsonl --env backend/.env --out results
//     [--levels PreA1,A1,A2,B1,B2] [--skills Grammar,Vocabulary] [--batches 2] [--judge-model <name>]

if (args is ["--self-check"]) return SelfCheck.Run();
var arguments = Arguments.Parse(args);
HashSet<long> Ids(string name) => (arguments.Optional(name) ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    .Select(long.Parse).ToHashSet();
if (arguments.Optional("judge-saved") is { } savedRun)
    return await AppPipeline.JudgeSavedAsync(savedRun, arguments.Required("out"),
        AppPipeline.Read(arguments.Required("env"), arguments.Optional("judge-model")), Ids("clear"), Ids("unsure"));
if (arguments.Optional("app-run") is not null)
    return await AppPipeline.RunAsync(Bank.Load(arguments.Required("bank")), arguments.Required("out"),
        AppPipeline.Read(arguments.Required("env"), arguments.Optional("judge-model")),
        arguments.List("skills", "Grammar,Vocabulary"), arguments.List("levels", "PreA1,A1,A2,B1,B2"), arguments.Number("batches", 2));
if (arguments.Optional("replay") is { } previousRun)
    return await Replay.RunAsync(previousRun, arguments.Required("out"), arguments.Optional("unwrap") == "yes",
        GeminiSettings(arguments.Required("env")));
var bankPath = arguments.Required("bank");
var outDir = arguments.Required("out");
var levels = arguments.List("levels", "PreA1,A1,A2,B1,B2");
var skills = arguments.List("skills", "Grammar,Vocabulary");
var batches = arguments.Number("batches", 2);
var batchSize = arguments.Number("batch-size", 5);
var random = new Random(arguments.Number("seed", 20261127));
Directory.CreateDirectory(outDir);

var gemini = GeminiSettings(arguments.Required("env"));

var bank = Bank.Load(bankPath);
Console.WriteLine($"Bank export: {bank.Rows.Count} versions; the local fingerprint equals the stored one for " +
                  $"{bank.FingerprintAgreement.Same} of {bank.FingerprintAgreement.Compared} single questions that have one.");
Console.WriteLine($"Writer and reviewer model: {gemini.Model}. Writer prompt {Writer.PromptVersion}, reviewer prompt {CatalogAiReviewVersion.Current}.");

var meter = new Meter();
using var writerHttp = new HttpClient(new MeteringHandler(meter)) { Timeout = TimeSpan.FromSeconds(Math.Clamp(gemini.TimeoutSeconds, 10, 180)) };
var unwrap = arguments.Optional("unwrap") == "yes";
using var reviewerHttp = new HttpClient(new MeteringHandler(meter) { UnwrapBareArrays = unwrap }) { Timeout = writerHttp.Timeout };
var writer = new Writer(writerHttp, gemini, meter);
var reviewer = new GeminiCatalogReviewer(reviewerHttp, Options.Create(gemini));

var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
using var candidatesFile = new StreamWriter(Path.Combine(outDir, "candidates.jsonl"), append: false, new UTF8Encoding(false));
using var batchesFile = new StreamWriter(Path.Combine(outDir, "batches.jsonl"), append: false, new UTF8Encoding(false));

var seenFingerprints = new HashSet<string>(StringComparer.Ordinal);
var seenWords = new List<HashSet<string>>();
var nextId = 1L;
var stop = false;

foreach (var skill in skills)
foreach (var level in levels)
{
    var generatedHere = new List<string>();
    for (var batch = 1; batch <= batches && !stop; batch++)
    {
        var request = new WriteRequest(skill, level, batchSize,
            bank.Labels(skill, level), bank.Avoid(skill, level, 20, random).Concat(generatedHere).ToList());

        var wrote = await writer.WriteAsync(request, CancellationToken.None);
        var batchRecord = new BatchRecord(skill, level, batch) { WriterMs = wrote.Ms, WriterError = wrote.Error, Written = wrote.Questions.Count };
        if (wrote.Error == "QUOTA") stop = true;

        var candidates = new List<Candidate>();
        foreach (var written in wrote.Questions)
        {
            var candidate = Candidate.From(nextId++, skill, level, batch, written, random);
            candidate.Reject(Gate.Structure(candidate));
            if (candidate.Rejections.Count == 0)
            {
                candidate.Reject(bank.DuplicateOf(candidate));
                var fingerprint = candidate.Fingerprint();
                var words = Bank.Words(candidate.Prompt);
                if (seenFingerprints.Contains(fingerprint)) candidate.Reject(["duplicate: another question of this run"]);
                else if (words.Count >= 5 && seenWords.Any(other => Bank.Similar(words, other)))
                    candidate.Reject(["duplicate: near copy of another question of this run"]);
                seenFingerprints.Add(fingerprint);
                if (words.Count >= 5) seenWords.Add(words);
                candidate.NearSelfStudyBank = bank.NearSelfStudy(candidate);
            }
            generatedHere.Add(candidate.Prompt);
            candidates.Add(candidate);
        }

        var toReview = candidates.Where(c => c.Rejections.Count == 0).ToList();
        if (toReview.Count > 0)
        {
            var watch = Stopwatch.StartNew();
            var (result, retries) = await ReviewWithPauseAsync(toReview.Select(c => c.ForReview()).ToList());
            batchRecord.ReviewerMs = (int)watch.ElapsedMilliseconds;
            batchRecord.ReviewerRetries = retries;
            batchRecord.Reviewed = toReview.Count;
            if (result.ExecutionStatus != "Succeeded")
            {
                // The checker could not run: nothing passes.
                batchRecord.ReviewerError = result.ErrorCode;
                foreach (var candidate in toReview) candidate.Reject([$"reviewer did not run: {result.ErrorCode}"]);
                if (result.ErrorCode == "CATALOG_AI_QUOTA_EXHAUSTED") stop = true;
            }
            else
            {
                foreach (var candidate in toReview) Gate.Judge(candidate, result.Findings);
                var strays = result.Findings.Count(f => !toReview.Any(c => Gate.IsAbout(f, c.Id)));
                if (strays > 0) throw new InvalidOperationException($"{strays} finding(s) could not be matched to a question.");
            }
        }

        batchRecord.Passed = candidates.Count(c => c.Rejections.Count == 0);
        foreach (var candidate in candidates) await candidatesFile.WriteLineAsync(JsonSerializer.Serialize(candidate, json));
        await batchesFile.WriteLineAsync(JsonSerializer.Serialize(batchRecord, json));
        await candidatesFile.FlushAsync();
        await batchesFile.FlushAsync();
        Console.WriteLine($"{skill,-10} {level,-5} batch {batch}: written {batchRecord.Written}, passed {batchRecord.Passed}, " +
                          $"writer {batchRecord.WriterMs} ms, check {batchRecord.ReviewerMs} ms" +
                          (batchRecord.WriterError is null ? "" : $", writer error {batchRecord.WriterError}") +
                          (batchRecord.ReviewerError is null ? "" : $", checker error {batchRecord.ReviewerError}"));
        await Task.Delay(1000);
    }
}

await File.WriteAllTextAsync(Path.Combine(outDir, "calls.json"), JsonSerializer.Serialize(meter.Calls, json), new UTF8Encoding(false));
if (unwrap) Console.WriteLine($"Replies that were a bare list and were put under their name: {meter.Unwrapped}");
Console.WriteLine(stop ? "STOPPED EARLY: the daily quota is used up." : "DONE");
return stop ? 2 : 0;

static GeminiOptions GeminiSettings(string envPath)
{
    var settings = DotEnv.Read(envPath, "Gemini__ApiKey", "Gemini__Model", "Gemini__TimeoutSeconds");
    var gemini = new GeminiOptions
    {
        ApiKey = settings.GetValueOrDefault("Gemini__ApiKey", ""),
        Model = settings.GetValueOrDefault("Gemini__Model", "gemini-2.5-flash"),
        TimeoutSeconds = int.TryParse(settings.GetValueOrDefault("Gemini__TimeoutSeconds"), out var seconds) ? seconds : 60,
    };
    if (string.IsNullOrWhiteSpace(gemini.ApiKey)) throw new InvalidOperationException("The env file has no Gemini__ApiKey.");
    return gemini;
}

// A per-minute limit or an overloaded model is waited out twice, so that the pass rate is about the questions and not
// about the plan's limits. The waits are counted and reported.
async Task<(Helix.Application.Features.QuestionCatalog.DTOs.CatalogAiCheckResult Result, int Retries)> ReviewWithPauseAsync(
    List<CatalogReviewQuestion> questions)
{
    for (var attempt = 0; ; attempt++)
    {
        var result = await reviewer.ReviewAsync(questions);
        if (attempt >= 2 || result.ErrorCode is not ("CATALOG_AI_RATE_LIMITED" or "CATALOG_AI_UNAVAILABLE" or "CATALOG_AI_TIMEOUT"))
            return (result, attempt);
        Console.WriteLine($"  checker: {result.ErrorCode}, waiting 65 s");
        await Task.Delay(TimeSpan.FromSeconds(65));
    }
}
