using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using AppGate = Helix.Application.Features.SelfStudy.Ai.SelfStudyAiGate;

namespace Helix.SelfStudyAiGate;

/// <summary>
/// Slice 2.0 of docs/development/self-study-stage2-plan.md, measured with the application's own pieces instead of this tool's
/// earlier copies: the v3 writer, <see cref="AppGate"/>, the catalog reviewer and the per-option judge. Nothing is
/// written to any database; duplicates are checked against the read-only bank export.
/// </summary>
public static class AppPipeline
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
        { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public sealed record Settings(GeminiOptions Gemini, SelfStudyAiOptions SelfStudy);

    /// <summary>Every <c>Gemini__*</c> and <c>SelfStudyAi__*</c> key of the env file, bound as the API binds them.</summary>
    public static Settings Read(string envPath, string? judgeModel)
    {
        var values = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in File.ReadLines(envPath))
        {
            var split = line.IndexOf('=');
            if (split <= 0 || line.TrimStart().StartsWith('#')) continue;
            var key = line[..split].Trim();
            if (!key.StartsWith("Gemini__", StringComparison.OrdinalIgnoreCase) &&
                !key.StartsWith("SelfStudyAi__", StringComparison.OrdinalIgnoreCase)) continue;
            values[key.Replace("__", ":")] = line[(split + 1)..].Trim().Trim('"', '\'');
        }
        var config = new ConfigurationBuilder().AddInMemoryCollection(values).Build();
        var gemini = new GeminiOptions();
        config.GetSection("Gemini").Bind(gemini);
        var selfStudy = new SelfStudyAiOptions();
        config.GetSection(SelfStudyAiOptions.SectionName).Bind(selfStudy);
        if (!string.IsNullOrWhiteSpace(judgeModel)) selfStudy.JudgeModel = judgeModel;
        if (string.IsNullOrWhiteSpace(gemini.ApiKey)) throw new InvalidOperationException("The env file has no Gemini__ApiKey.");
        return new(gemini, selfStudy);
    }

    private static HttpClient Client(Meter meter, GeminiOptions gemini) =>
        new(new MeteringHandler(meter)) { Timeout = TimeSpan.FromSeconds(Math.Clamp(gemini.TimeoutSeconds, 10, 180)) };

    private sealed record SavedQuestion(long Id, string Skill, string Level, int Batch, string Prompt, List<Option> Options,
        string? CorrectKey, bool Passed);

    /// <summary>The judge alone, on the questions an earlier run let through, grouped as that run wrote them (5 to a call).</summary>
    public static async Task<int> JudgeSavedAsync(string candidatesPath, string outDir, Settings settings, IReadOnlySet<long> clear,
        IReadOnlySet<long> unsure)
    {
        Directory.CreateDirectory(outDir);
        var saved = File.ReadLines(candidatesPath).Where(l => l.StartsWith('{'))
            .Select(l => JsonSerializer.Deserialize<SavedQuestion>(l, Json)!).Where(q => q.Passed).ToList();
        var meter = new Meter();
        using var http = Client(meter, settings.Gemini);
        var judge = new GeminiSelfStudyOptionJudge(http, Options.Create(settings.Gemini), Options.Create(settings.SelfStudy));
        var random = new Random(20261201);
        Console.WriteLine($"Judging {saved.Count} saved questions; judge model {(string.IsNullOrWhiteSpace(settings.SelfStudy.JudgeModel) ? settings.Gemini.Model : settings.SelfStudy.JudgeModel)}.");

        await using var output = new StreamWriter(Path.Combine(outDir, "judged.jsonl"), false, new UTF8Encoding(false));
        var failedCalls = 0;
        foreach (var group in saved.GroupBy(q => (q.Skill, q.Level, q.Batch)))
        {
            var candidates = group.Select(q => new AiCandidate
            {
                Number = q.Id, Skill = q.Skill, Level = q.Level, Prompt = q.Prompt,
                Options = q.Options.Select(o => new AiOption(o.Key, o.Content)).ToList(), CorrectKey = q.CorrectKey,
                Label = "", RationaleVi = "", CommonMistakeVi = "",
            }).ToList();
            var (sentences, map) = AppGate.JudgeSentences(candidates, random);
            var watch = Stopwatch.StartNew();
            var verdicts = await judge.JudgeAsync(sentences);
            if (verdicts.ExecutionStatus != "Succeeded") failedCalls++;
            if (group.Key == saved.Select(q => (q.Skill, q.Level, q.Batch)).First()) Console.WriteLine($"Judge prompt {verdicts.PromptVersion}, model {verdicts.Model}.");
            AppGate.ApplyJudge(candidates, map, verdicts);
            Console.WriteLine($"{group.Key.Skill,-10} {group.Key.Level,-5} batch {group.Key.Batch}: {candidates.Count(c => !c.Passed)} of {candidates.Count} rejected, {watch.ElapsedMilliseconds} ms" +
                              (verdicts.ErrorCode is null ? "" : $", error {verdicts.ErrorCode}"));
            foreach (var candidate in candidates)
            {
                var accepted = map.Where(p => p.Value.Number == candidate.Number && verdicts.Acceptable.GetValueOrDefault(p.Key))
                    .Select(p => p.Value.Key).Order().ToList();
                await output.WriteLineAsync(JsonSerializer.Serialize(new
                {
                    id = candidate.Number, candidate.Skill, candidate.Level, candidate.Prompt,
                    options = candidate.Options, correctKey = candidate.CorrectKey, accepted, rejections = candidate.Rejections,
                    reference = clear.Contains(candidate.Number) ? "clear" : unsure.Contains(candidate.Number) ? "unsure" : "",
                }, Json));
            }
            await Task.Delay(500);
        }
        await output.DisposeAsync(); // read back below
        await File.WriteAllTextAsync(Path.Combine(outDir, "calls.json"), JsonSerializer.Serialize(meter.Calls, Json), new UTF8Encoding(false));

        var judged = File.ReadLines(Path.Combine(outDir, "judged.jsonl")).Select(l => JsonDocument.Parse(l).RootElement).ToList();
        int Rejected(Func<JsonElement, bool> which) => judged.Count(j => which(j) && j.GetProperty("rejections").GetArrayLength() > 0);
        int Count(Func<JsonElement, bool> which) => judged.Count(which);
        bool Ref(JsonElement j, string r) => j.GetProperty("reference").GetString() == r;
        Console.WriteLine($"Clearly ambiguous caught: {Rejected(j => Ref(j, "clear"))} of {Count(j => Ref(j, "clear"))}");
        Console.WriteLine($"Uncertain caught: {Rejected(j => Ref(j, "unsure"))} of {Count(j => Ref(j, "unsure"))}");
        Console.WriteLine($"Others rejected: {Rejected(j => Ref(j, ""))} of {Count(j => Ref(j, ""))}");
        Console.WriteLine($"Judge calls: {meter.Calls.Count}, failed batches: {failedCalls}, median {Median(meter.Calls.Select(c => c.Ms))} ms");
        return failedCalls == 0 ? 0 : 1;
    }

    /// <summary>The whole job pipeline of the API, minus the save: write, shape, duplicates, reviewer, judge.</summary>
    public static async Task<int> RunAsync(Bank bank, string outDir, Settings settings, IReadOnlyList<string> skills,
        IReadOnlyList<string> levels, int batches)
    {
        Directory.CreateDirectory(outDir);
        var policy = settings.SelfStudy.ToPolicy();
        var (writerMeter, reviewerMeter, judgeMeter) = (new Meter(), new Meter(), new Meter());
        using var writerHttp = Client(writerMeter, settings.Gemini);
        using var reviewerHttp = Client(reviewerMeter, settings.Gemini);
        using var judgeHttp = Client(judgeMeter, settings.Gemini);
        var writer = new GeminiSelfStudyQuestionWriter(writerHttp, Options.Create(settings.Gemini), Options.Create(settings.SelfStudy));
        var reviewer = new GeminiCatalogReviewer(reviewerHttp, Options.Create(settings.Gemini));
        var judge = new GeminiSelfStudyOptionJudge(judgeHttp, Options.Create(settings.Gemini), Options.Create(settings.SelfStudy));
        Console.WriteLine($"Reviewer {CatalogAiReviewVersion.Current}; " +
                          $"model {settings.Gemini.Model}, judge model {(string.IsNullOrWhiteSpace(settings.SelfStudy.JudgeModel) ? settings.Gemini.Model : settings.SelfStudy.JudgeModel)}; {policy.QuestionsPerJob} per job.");

        // Both banks, as the API compares: the same fingerprint anywhere, or nearly the same wording in the same skill.
        var fingerprints = bank.Rows.SelectMany(r => new[]
                { r.Fingerprint, CatalogWorkflowPolicy.Fingerprint(r.Prompt, (r.Options ?? []).Select(o => o ?? "")) })
            .OfType<string>().Where(f => f.Length > 0).ToHashSet(StringComparer.Ordinal);
        var words = skills.ToDictionary(s => s, s => bank.Rows.Where(r => r.Skill == s)
            .Select(r => (IReadOnlySet<string>)AppGate.Words(r.Prompt)).Where(w => w.Count >= AppGate.MinComparableWords).ToList());

        await using var candidatesFile = new StreamWriter(Path.Combine(outDir, "candidates.jsonl"), false, new UTF8Encoding(false));
        await using var batchesFile = new StreamWriter(Path.Combine(outDir, "batches.jsonl"), false, new UTF8Encoding(false));
        var id = 1L;
        var jobSeed = 1;
        var failedJobs = 0;
        foreach (var skill in skills)
        foreach (var level in levels)
        {
            var labels = bank.Rows.Where(r => r.BankType == "practice" && r.Skill == skill && r.Cefr == level && r.Label is not null)
                .Select(r => r.Label!).DistinctBy(CatalogDetailLabel.ToKey, StringComparer.Ordinal).Order(StringComparer.Ordinal).Take(40).ToList();
            var savedHere = new List<string>();
            for (var batch = 1; batch <= batches; batch++)
            {
                var random = new Random(unchecked(jobSeed++ * 7919));
                var avoid = bank.Rows.Where(r => r.BankType == "practice" && r.Status == "Approved" && !r.Passage && r.Skill == skill && r.Cefr == level)
                    .Select(r => r.Prompt).OrderBy(_ => random.Next()).Take(20).Concat(savedHere).ToList();
                var record = new Dictionary<string, object?> { ["skill"] = skill, ["level"] = level, ["batch"] = batch };
                var watch = Stopwatch.StartNew();
                var written = await writer.WriteAsync(new SelfStudyWriteRequest(skill, level, policy.QuestionsPerJob, labels, avoid));
                record["writeMs"] = watch.ElapsedMilliseconds;
                record["writerPrompt"] = written.PromptVersion;
                if (written.ExecutionStatus != "Succeeded")
                {
                    record["error"] = "writer " + written.ErrorCode;
                    failedJobs++;
                    await batchesFile.WriteLineAsync(JsonSerializer.Serialize(record, Json));
                    Console.WriteLine($"{skill,-10} {level,-5} batch {batch}: writer failed {written.ErrorCode}");
                    continue;
                }
                var candidates = AppGate.Candidates(skill, level, written.Questions.Take(policy.QuestionsPerJob), random);
                foreach (var candidate in candidates)
                    foreach (var reason in AppGate.Structure(candidate)) candidate.Reject(reason);
                AppGate.RejectDuplicates(candidates, fingerprints, words[skill]);
                var afterShape = candidates.Count(c => c.Passed);

                string? error = null;
                if (candidates.Any(c => c.Passed))
                {
                    watch.Restart();
                    var review = await reviewer.ReviewAsync(candidates.Where(c => c.Passed).Select(c => c.ForReview()).ToList());
                    record["reviewMs"] = watch.ElapsedMilliseconds;
                    if (review.ExecutionStatus != "Succeeded") error = "reviewer " + review.ErrorCode;
                    AppGate.ApplyReview(candidates, review);
                }
                var afterReview = candidates.Count(c => c.Passed);
                Dictionary<long, List<string>> accepted = [];
                if (error is null && candidates.Any(c => c.Passed))
                {
                    var (sentences, map) = AppGate.JudgeSentences(candidates, random);
                    watch.Restart();
                    var verdicts = await judge.JudgeAsync(sentences);
                    record["judgeMs"] = watch.ElapsedMilliseconds;
                    record["judgePrompt"] = verdicts.PromptVersion;
                    if (verdicts.ExecutionStatus != "Succeeded") error = "judge " + verdicts.ErrorCode;
                    AppGate.ApplyJudge(candidates, map, verdicts);
                    accepted = map.Where(p => verdicts.Acceptable.GetValueOrDefault(p.Key)).GroupBy(p => p.Value.Number)
                        .ToDictionary(g => g.Key, g => g.Select(p => p.Value.Key).Order().ToList());
                }
                if (error is not null) failedJobs++;

                foreach (var candidate in candidates)
                {
                    if (candidate.Passed)
                    {
                        // As if saved: later jobs of the cell must not repeat it.
                        savedHere.Add(candidate.Prompt);
                        fingerprints.Add(candidate.Fingerprint());
                        words[skill].Add(AppGate.Words(candidate.Prompt));
                    }
                    await candidatesFile.WriteLineAsync(JsonSerializer.Serialize(new
                    {
                        id = id++, skill, level, batch, candidate.Prompt, candidate.Options, candidate.CorrectKey, candidate.Label,
                        candidate.RationaleVi, candidate.CommonMistakeVi, candidate.Rejections,
                        findings = candidate.Findings.Select(f => new { f.Code, f.Evidence }),
                        judgeAccepted = accepted.GetValueOrDefault(candidate.Number), passed = candidate.Passed,
                    }, Json));
                }
                record["written"] = candidates.Count;
                record["afterShape"] = afterShape;
                record["afterReview"] = afterReview;
                record["passed"] = candidates.Count(c => c.Passed);
                record["error"] = error;
                await batchesFile.WriteLineAsync(JsonSerializer.Serialize(record, Json));
                await candidatesFile.FlushAsync();
                await batchesFile.FlushAsync();
                Console.WriteLine($"{skill,-10} {level,-5} batch {batch}: written {candidates.Count}, shape+dup {afterShape}, reviewer {afterReview}, judge {record["passed"]}" +
                                  $" ({record["writeMs"]}/{record.GetValueOrDefault("reviewMs")}/{record.GetValueOrDefault("judgeMs")} ms)" + (error is null ? "" : $", {error}"));
                await Task.Delay(500);
            }
        }
        var calls = new { writer = writerMeter.Calls, reviewer = reviewerMeter.Calls, judge = judgeMeter.Calls };
        await File.WriteAllTextAsync(Path.Combine(outDir, "calls.json"), JsonSerializer.Serialize(calls, Json), new UTF8Encoding(false));
        Console.WriteLine($"Calls: writer {writerMeter.Calls.Count}, reviewer {reviewerMeter.Calls.Count}, judge {judgeMeter.Calls.Count}; failed jobs {failedJobs}");
        return 0;
    }

    private static long Median(IEnumerable<int> values)
    {
        var sorted = values.Order().ToList();
        return sorted.Count == 0 ? 0 : sorted[sorted.Count / 2];
    }
}
