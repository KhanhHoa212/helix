using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.SelfStudyAiGate;

/// <summary>
/// Sends the batches of an earlier run whose review could not run to the same reviewer again, with nothing rewritten.
/// It keeps what the model wrote, to see why the reviewer could not read it (only the model's text, never a header).
/// With <c>unwrap</c> it also judges those batches through the bare-list workaround and writes the whole run again,
/// so that its pass rate is about the questions. The first run's files are left as they are.
/// </summary>
public static class Replay
{
    private const string NotRun = "reviewer did not run";

    public static async Task<int> RunAsync(string runDir, string outDir, bool unwrap, GeminiOptions gemini)
    {
        Directory.CreateDirectory(outDir);
        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            PreferredObjectCreationHandling = JsonObjectCreationHandling.Populate,
        };
        List<T> Load<T>(string name) => File.ReadLines(Path.Combine(runDir, name))
            .Select(line => JsonSerializer.Deserialize<T>(line, json)!).ToList();
        var candidates = Load<Candidate>("candidates.jsonl");
        var batches = Load<BatchRecord>("batches.jsonl");
        var failed = candidates.Where(c => c.Rejections.Any(r => r.StartsWith(NotRun, StringComparison.Ordinal)))
            .GroupBy(c => (c.Skill, c.Level, c.Batch))
            .ToList();
        var meter = new Meter();
        foreach (var batch in failed)
        {
            var name = $"{batch.Key.Skill}-{batch.Key.Level}-b{batch.Key.Batch}";
            var answers = 0;
            var handler = new MeteringHandler(meter)
            {
                Capture = body => File.WriteAllText(Path.Combine(outDir, $"{name}-answer{++answers}.json"), body, new UTF8Encoding(false)),
                UnwrapBareArrays = unwrap,
            };
            using var http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(Math.Clamp(gemini.TimeoutSeconds, 10, 180)) };
            var members = batch.OrderBy(c => c.Id).ToList();
            var before = meter.Calls.Count;
            var watch = Stopwatch.StartNew();
            var result = await new GeminiCatalogReviewer(http, Options.Create(gemini)).ReviewAsync(members.Select(c => c.ForReview()).ToList());
            var ms = (int)watch.ElapsedMilliseconds;
            if (unwrap)
            {
                var record = batches.Single(b => b.Skill == batch.Key.Skill && b.Level == batch.Key.Level && b.Batch == batch.Key.Batch);
                record.ReviewerMs = ms;
                record.ReviewerError = result.ExecutionStatus == "Succeeded" ? null : result.ErrorCode;
                if (result.ExecutionStatus == "Succeeded")
                    foreach (var candidate in members)
                    {
                        candidate.Rejections.RemoveAll(r => r.StartsWith(NotRun, StringComparison.Ordinal));
                        Gate.Judge(candidate, result.Findings);
                    }
                record.Passed = candidates.Count(c => c.Skill == record.Skill && c.Level == record.Level && c.Batch == record.Batch && c.Passed);
            }
            Console.WriteLine($"{name}: ids {members[0].Id}-{members[^1].Id}, {result.ExecutionStatus} {result.ErrorCode}, " +
                              $"requests {meter.Calls.Count - before}, {ms} ms" + (unwrap ? $", passed {members.Count(c => c.Passed)}" : ""));
            await Task.Delay(2000);
        }
        Console.WriteLine($"Replies that were a bare list and were put under their name: {meter.Unwrapped}");
        await File.WriteAllTextAsync(Path.Combine(outDir, "replay-calls.json"), JsonSerializer.Serialize(meter.Calls, json), new UTF8Encoding(false));
        if (unwrap)
        {
            await File.WriteAllLinesAsync(Path.Combine(outDir, "candidates.jsonl"), candidates.Select(c => JsonSerializer.Serialize(c, json)), new UTF8Encoding(false));
            await File.WriteAllLinesAsync(Path.Combine(outDir, "batches.jsonl"), batches.Select(b => JsonSerializer.Serialize(b, json)), new UTF8Encoding(false));
            File.Copy(Path.Combine(runDir, "calls.json"), Path.Combine(outDir, "calls.json"), overwrite: true);
        }
        return 0;
    }
}
