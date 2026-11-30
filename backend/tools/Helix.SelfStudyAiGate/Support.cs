using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Helix.Application.Features.QuestionCatalog;

namespace Helix.SelfStudyAiGate;

public sealed record BankRow(long Id, int BankId, string BankType, string Skill, string? Cefr, string Status,
    string? Fingerprint, string Prompt, bool Passage, List<string?>? Options, string? Label);

/// <summary>Both banks from the read-only export. Placement questions are only compared with, here on this machine.</summary>
public sealed partial class Bank
{
    public IReadOnlyList<BankRow> Rows { get; private init; } = [];
    public (int Same, int Compared) FingerprintAgreement { get; private init; }
    private readonly Dictionary<string, BankRow> _byFingerprint = new(StringComparer.Ordinal);
    private List<(long Id, HashSet<string> Words)> _placement = [];
    private List<HashSet<string>> _selfStudy = [];

    public static Bank Load(string path)
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var rows = File.ReadLines(path).Where(line => line.StartsWith('{'))
            .Select(line => JsonSerializer.Deserialize<BankRow>(line, options)!).ToList();
        static string Local(BankRow row) =>
            CatalogWorkflowPolicy.Fingerprint(row.Prompt, (row.Options ?? []).Select(o => o ?? ""));
        var comparable = rows.Where(r => !r.Passage && !string.IsNullOrEmpty(r.Fingerprint)).ToList();
        var bank = new Bank
        {
            Rows = rows,
            FingerprintAgreement = (comparable.Count(r => string.Equals(Local(r), r.Fingerprint, StringComparison.OrdinalIgnoreCase)),
                comparable.Count),
        };
        foreach (var row in rows)
        {
            // Both the stored fingerprint and one computed here: legacy rows have none stored.
            bank._byFingerprint.TryAdd(Local(row), row);
            if (!string.IsNullOrEmpty(row.Fingerprint)) bank._byFingerprint.TryAdd(row.Fingerprint, row);
        }
        bank._placement = rows.Where(r => r.BankType == "placement").Select(r => (r.Id, Words(r.Prompt)))
            .Where(r => r.Item2.Count >= 5).ToList();
        bank._selfStudy = rows.Where(r => r.BankType == "practice").Select(r => Words(r.Prompt))
            .Where(w => w.Count >= 5).ToList();
        return bank;
    }

    private IEnumerable<BankRow> SelfStudyApproved(string skill, string level) => Rows.Where(r =>
        r.BankType == "practice" && r.Status == "Approved" && !r.Passage && r.Skill == skill && r.Cefr == level);

    public List<string> Labels(string skill, string level) => SelfStudyApproved(skill, level)
        .Select(r => r.Label).OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).Order(StringComparer.Ordinal).ToList();

    /// <summary>Some of the self-study questions already there, for the writer not to repeat. Never placement ones.</summary>
    public List<string> Avoid(string skill, string level, int count, Random random) => SelfStudyApproved(skill, level)
        .Select(r => r.Prompt).OrderBy(_ => random.Next()).Take(count).ToList();

    public IEnumerable<string> DuplicateOf(Candidate candidate)
    {
        if (_byFingerprint.TryGetValue(candidate.Fingerprint(), out var existing))
        {
            yield return $"duplicate: same question as {existing.BankType} version {existing.Id}";
            yield break;
        }
        var words = Words(candidate.Prompt);
        if (words.Count < 5) yield break;
        var near = _placement.FirstOrDefault(p => Similar(words, p.Words));
        if (near.Id != 0) yield return $"duplicate: near copy of placement version {near.Id}";
    }

    public bool NearSelfStudy(Candidate candidate)
    {
        var words = Words(candidate.Prompt);
        return words.Count >= 5 && _selfStudy.Any(other => Similar(words, other));
    }

    public static HashSet<string> Words(string text) =>
        Token().Matches(text.ToLowerInvariant()).Select(m => m.Value).ToHashSet(StringComparer.Ordinal);

    /// <summary>The catalog's own near-copy rule: at least 85 percent of the words shared.</summary>
    public static bool Similar(HashSet<string> a, HashSet<string> b) =>
        (double)a.Intersect(b).Count() / Math.Max(1, a.Union(b).Count()) >= 0.85;

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Token();
}

public sealed class BatchRecord(string skill, string level, int batch)
{
    public string Skill { get; } = skill;
    public string Level { get; } = level;
    public int Batch { get; } = batch;
    public int Written { get; set; }
    public int Reviewed { get; set; }
    public int Passed { get; set; }
    public int WriterMs { get; set; }
    public int ReviewerMs { get; set; }
    public int ReviewerRetries { get; set; }
    public string? WriterError { get; set; }
    public string? ReviewerError { get; set; }
}

public sealed record CallRecord(string Kind, string Model, int Status, int Ms, int PromptTokens, int OutputTokens, int ThoughtTokens);

public sealed class Meter
{
    public static readonly HttpRequestOptionsKey<string> Kind = new("gate-kind");
    public List<CallRecord> Calls { get; } = [];
    public int WriterRetries { get; set; }
    /// <summary>Checker replies that arrived as a bare list and were put back under their name.</summary>
    public int Unwrapped { get; set; }
}

/// <summary>Counts every request to the model, its time and its tokens. Never logs headers or bodies.</summary>
public sealed class MeteringHandler(Meter meter) : DelegatingHandler(new HttpClientHandler())
{
    /// <summary>Set only by <see cref="Replay"/>: receives the text the model wrote, and nothing else of the exchange.</summary>
    public Action<string>? Capture { get; init; }

    /// <summary>
    /// A workaround inside this trial tool only. The reviewer asks for {"solutions": [...]} and then {"checks": [...]},
    /// but the model sometimes writes the bare list, which the reviewer in src reads as CATALOG_AI_INVALID_REVIEW. With
    /// this on, the list is put back under its name before the unchanged reviewer reads it.
    /// </summary>
    public bool UnwrapBareArrays { get; init; }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var kind = request.Options.TryGetValue(Meter.Kind, out var named) ? named : "checker";
        var model = request.RequestUri?.Segments.LastOrDefault()?.Split(':')[0] ?? "?";
        var watch = Stopwatch.StartNew();
        var response = await base.SendAsync(request, cancellationToken);
        await response.Content.LoadIntoBufferAsync(cancellationToken);
        var (prompt, output, thoughts) = (0, 0, 0);
        if (response.IsSuccessStatusCode)
        {
            try
            {
                using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
                if (document.RootElement.TryGetProperty("usageMetadata", out var usage))
                {
                    int Count(string name) => usage.TryGetProperty(name, out var value) ? value.GetInt32() : 0;
                    (prompt, output, thoughts) = (Count("promptTokenCount"), Count("candidatesTokenCount"), Count("thoughtsTokenCount"));
                }
                if (Capture is not null && document.RootElement.TryGetProperty("candidates", out var answers) &&
                    answers[0].TryGetProperty("content", out var content) && content.TryGetProperty("parts", out var parts))
                    Capture(string.Concat(parts.EnumerateArray().Where(p => p.TryGetProperty("text", out _))
                        .Select(p => p.GetProperty("text").GetString())));
            }
            catch (JsonException) { }
        }
        lock (meter.Calls)
            meter.Calls.Add(new(kind, model, (int)response.StatusCode, (int)watch.ElapsedMilliseconds, prompt, output, thoughts));
        if (UnwrapBareArrays && kind == "checker" && response.IsSuccessStatusCode &&
            Rewrapped(await response.Content.ReadAsStringAsync(cancellationToken)) is { } rewrapped)
        {
            meter.Unwrapped++;
            response.Content = new StringContent(rewrapped, System.Text.Encoding.UTF8, "application/json");
        }
        return response;
    }

    /// <summary>The provider's reply with a bare list put under the name the reviewer reads, or null to leave it alone.</summary>
    public static string? Rewrapped(string body)
    {
        try
        {
            var root = JsonNode.Parse(body);
            if (root?["candidates"]?[0]?["content"]?["parts"] is not JsonArray parts) return null;
            var text = string.Concat(parts.Select(p => p?["text"]?.GetValue<string>()));
            if (JsonNode.Parse(text) is not JsonArray list || list.Count == 0 || list[0] is not JsonObject first) return null;
            var name = first.ContainsKey("answerOptionKeys") ? "solutions" : first.ContainsKey("explanationSupported") ? "checks" : null;
            if (name is null) return null;
            root["candidates"]![0]!["content"]!["parts"] =
                new JsonArray(new JsonObject { ["text"] = new JsonObject { [name] = list }.ToJsonString() });
            return root.ToJsonString();
        }
        catch (JsonException) { return null; }
    }
}

public static class DotEnv
{
    /// <summary>Only the named keys are read; their values are never printed.</summary>
    public static Dictionary<string, string> Read(string path, params string[] keys) => File.ReadLines(path)
        .Select(line => line.Split('=', 2))
        .Where(parts => parts.Length == 2 && keys.Contains(parts[0].Trim()))
        .ToDictionary(parts => parts[0].Trim(), parts => parts[1].Trim().Trim('"'));
}

public sealed class Arguments(Dictionary<string, string> values)
{
    public static Arguments Parse(string[] args)
    {
        var values = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i + 1 < args.Length; i += 2) values[args[i].TrimStart('-')] = args[i + 1];
        return new(values);
    }

    public string? Optional(string name) => values.GetValueOrDefault(name);

    public string Required(string name) =>
        values.TryGetValue(name, out var value) ? value : throw new ArgumentException($"--{name} is required.");

    public List<string> List(string name, string fallback) =>
        values.GetValueOrDefault(name, fallback).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();

    public int Number(string name, int fallback) => int.TryParse(values.GetValueOrDefault(name), out var value) ? value : fallback;
}
