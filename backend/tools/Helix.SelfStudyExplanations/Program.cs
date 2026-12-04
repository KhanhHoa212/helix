using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.SelfStudyExplanations;
using Microsoft.EntityFrameworkCore;

// Rewrites the explanations of approved self-study questions in Vietnamese, for a coordinator to review
// (docs/development/self-study-improvements-plan.md, slice 4).
//
//   --self-check                                   no network, no database
//   --env backend/.env --out <dir> [--limit 29] [--short-under 0] [--model <name>]
//        Dry run. Reads the questions READ-ONLY, asks Gemini, checks the answers and writes <dir>/drafts.jsonl and
//        <dir>/review.html. Writes nothing to the database. Without --short-under only explanations with no Vietnamese are taken.
//   --env backend/.env --apply <dir>/drafts.jsonl --coordinator <userId>
//        Saves each line without problems as a successor DRAFT of its question, through the catalog's own handler. No review is
//        recorded: a coordinator approves them in the question bank. Delete a line from the file to leave that question alone.
//
// The database is the one in the env file, which is the team's shared database: every run needs the owner's approval.

var arguments = args.Select((value, index) => (value, index)).Where(x => x.value.StartsWith("--", StringComparison.Ordinal))
    .ToDictionary(x => x.value[2..], x => x.index + 1 < args.Length && !args[x.index + 1].StartsWith("--", StringComparison.Ordinal)
        ? args[x.index + 1] : "yes");
var json = new JsonSerializerOptions(JsonSerializerDefaults.Web)
    { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

if (arguments.ContainsKey("self-check")) return SelfCheck();
if (!arguments.TryGetValue("env", out var envPath)) return Usage();
var env = File.ReadLines(envPath).Select(l => l.Split('=', 2)).Where(p => p.Length == 2)
    .GroupBy(p => p[0].Trim()).ToDictionary(g => g.Key, g => g.Last()[1].Trim().Trim('"'));
var connection = env.GetValueOrDefault("ConnectionStrings__DefaultConnection") ?? throw new InvalidOperationException("No connection string.");
ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);

if (arguments.TryGetValue("apply", out var draftsPath)) return await ApplyAsync(draftsPath);
if (!arguments.TryGetValue("out", out var outDir)) return Usage();
return await DryRunAsync(outDir);

async Task<int> DryRunAsync(string output)
{
    var limit = int.TryParse(arguments.GetValueOrDefault("limit"), out var l) ? l : 29;
    var shortUnder = int.TryParse(arguments.GetValueOrDefault("short-under"), out var s) ? s : 0;
    var apiKey = env.GetValueOrDefault("Gemini__ApiKey") ?? "";
    var model = arguments.GetValueOrDefault("model") ?? env.GetValueOrDefault("Gemini__Model") ?? "gemini-2.5-flash";
    if (apiKey.Length == 0) throw new InvalidOperationException("The env file has no Gemini__ApiKey.");

    List<Draft> drafts;
    await using (var db = Open())
    {
        await db.Database.OpenConnectionAsync();
        await db.Database.ExecuteSqlRawAsync("SET default_transaction_read_only = on");
        drafts = await CandidatesAsync(db, shortUnder);
    }
    drafts = drafts.Take(limit).ToList();
    Console.WriteLine($"Questions to rewrite: {drafts.Count} (model {model}, prompt {ExplanationRules.PromptVersion}).");

    using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(120) };
    var writer = new Writer(http, apiKey, model);
    foreach (var batch in drafts.Chunk(8))
    {
        var (answers, error) = await writer.WriteAsync(batch, CancellationToken.None);
        if (error is not null)
        {
            Console.WriteLine($"Stopped: {error}.");
            foreach (var d in batch) d.Problems = [$"not written: {error}"];
            if (error.Contains("402", StringComparison.Ordinal)) break;
            continue;
        }
        foreach (var draft in batch)
        {
            var answer = answers!.FirstOrDefault(a => a.QuestionId == draft.VersionId);
            draft.RationaleVi = answer?.RationaleVi?.Trim() ?? "";
            draft.CommonMistakeVi = answer?.CommonMistakeVi?.Trim() ?? "";
            draft.Problems = answer is null ? ["missing from the reply"] : ExplanationRules.Problems(draft);
        }
        Console.WriteLine($"  batch of {batch.Length}: {batch.Count(d => d.Problems.Count == 0)} usable");
    }

    Directory.CreateDirectory(output);
    await File.WriteAllLinesAsync(Path.Combine(output, "drafts.jsonl"), drafts.Select(d => JsonSerializer.Serialize(d, json)), new UTF8Encoding(false));
    await File.WriteAllTextAsync(Path.Combine(output, "review.html"), ReviewPage(drafts), new UTF8Encoding(false));
    Console.WriteLine($"Usable: {drafts.Count(d => d.Problems.Count == 0)} of {drafts.Count}. Read {Path.Combine(output, "review.html")}; nothing was written to the database.");
    return 0;
}

async Task<List<Draft>> CandidatesAsync(ApplicationDbContext db, int shortUnder)
{
    var bankId = await db.CatalogBanks.AsNoTracking()
        .Where(b => b.ManagementScope == "CoordinatorShared" && b.Status == "Active" && b.Bank.Type == BankType.Practice)
        .Select(b => b.BankId).SingleAsync();
    var rows = await db.QuestionContentVersions.AsNoTracking().Include(v => v.Options)
        .Where(v => v.BankId == bankId && v.DeletedAt == null && v.ReviewStatus == "Approved" && v.IsCurrentForSelection &&
                    !db.QuestionContentVersions.Any(o => o.QuestionId == v.QuestionId && o.ReviewStatus == "Draft" && o.DeletedAt == null))
        .Join(db.SkillAreas, v => v.SkillAreaId, a => a.Id, (v, a) => new { Version = v, Skill = a.Name })
        .OrderBy(x => x.Skill).ThenBy(x => x.Version.TargetCefr).ThenBy(x => x.Version.Id)
        .ToListAsync();
    var drafts = new List<Draft>();
    foreach (var row in rows)
    {
        var rationale = Rationale(row.Version.ExplanationJson);
        var english = ExplanationRules.VietnameseLetters().Count(rationale) < 3;
        if (!english && !(shortUnder > 0 && rationale.Length < shortUnder)) continue;
        var options = row.Version.Options.OrderBy(o => o.DisplayOrder).ToList();
        if (options.Count(o => o.IsCorrect) != 1) continue;
        drafts.Add(new Draft
        {
            VersionId = row.Version.Id, QuestionId = row.Version.QuestionId, Skill = row.Skill, Cefr = row.Version.TargetCefr,
            Prompt = row.Version.Prompt, Options = options.Select(o => o.Content).ToList(),
            Correct = options.Single(o => o.IsCorrect).Content, OldRationale = rationale,
        });
    }
    return drafts;
}

async Task<int> ApplyAsync(string path)
{
    if (!long.TryParse(arguments.GetValueOrDefault("coordinator"), out var coordinatorId)) return Usage();
    var drafts = File.ReadLines(path).Where(l => l.TrimStart().StartsWith('{'))
        .Select(l => JsonSerializer.Deserialize<Draft>(l, json)!).ToList();
    var user = new SignedIn(coordinatorId);
    int saved = 0, skipped = 0;
    foreach (var draft in drafts)
    {
        if (ExplanationRules.Problems(draft) is { Count: > 0 } problems)
        {
            Console.WriteLine($"  skip q-{draft.VersionId}: {string.Join("; ", problems)}");
            skipped++;
            continue;
        }
        await using var db = Open();
        var version = await db.QuestionContentVersions.AsNoTracking().Include(v => v.Options)
            .SingleOrDefaultAsync(v => v.Id == draft.VersionId && v.DeletedAt == null && v.ReviewStatus == "Approved" && v.IsCurrentForSelection);
        if (version is null)
        {
            Console.WriteLine($"  skip q-{draft.VersionId}: no longer the current approved version");
            skipped++;
            continue;
        }
        var skill = await db.SkillAreas.AsNoTracking().Where(a => a.Id == version.SkillAreaId).Select(a => a.Name).SingleAsync();
        var label = await db.QuestionDetailLabels.AsNoTracking().Where(x => x.QuestionId == version.QuestionId).Select(x => x.Label).FirstOrDefaultAsync();
        var old = JsonSerializer.Deserialize<CatalogExplanation>(version.ExplanationJson, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var input = new CatalogQuestionInput
        {
            SupersedesVersionId = version.Id, BankType = BankType.Practice, SkillAreaId = version.SkillAreaId, SkillCode = skill,
            Type = Enum.Parse<QuestionType>(version.Type), Prompt = version.Prompt, MaxPoints = version.MaxPoints,
            TargetCefr = version.TargetCefr, DetailLabel = label,
            Options = version.Options.OrderBy(o => o.DisplayOrder)
                .Select(o => new CatalogOptionInput(o.OptionKey, o.Content, o.DisplayOrder, o.IsCorrect)).ToArray(),
            Explanation = new CatalogExplanation(draft.RationaleVi, old?.EvidenceQuote,
                string.IsNullOrWhiteSpace(draft.CommonMistakeVi) ? null : draft.CommonMistakeVi),
            OriginKind = version.OriginKind, ContentJobId = version.ContentJobId, SourceSegmentId = version.SourceSegmentId,
        };
        try
        {
            var result = await new SaveCatalogQuestionHandler(db, user).Handle(new SaveCatalogQuestionCommand(input), CancellationToken.None);
            Console.WriteLine($"  saved q-{draft.VersionId} -> draft {result.EntryId}");
            saved++;
        }
        catch (Exception exception) when (exception is Helix.Application.Common.Exceptions.ConflictException
                                              or Helix.Application.Common.Exceptions.ValidationException
                                              or Helix.Application.Common.Exceptions.ForbiddenAccessException)
        {
            Console.WriteLine($"  skip q-{draft.VersionId}: {exception.Message}");
            skipped++;
        }
    }
    Console.WriteLine($"Saved {saved} drafts, skipped {skipped}. Approve them in the question bank (origin filter, then review).");
    return 0;
}

static string Rationale(string explanationJson)
{
    try
    {
        using var document = JsonDocument.Parse(explanationJson);
        return document.RootElement.ValueKind == JsonValueKind.Object && document.RootElement.TryGetProperty("rationale", out var value)
            ? value.GetString() ?? ""
            : "";
    }
    catch (JsonException) { return ""; }
}

static string ReviewPage(IEnumerable<Draft> drafts)
{
    var html = new StringBuilder("""
        <!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>Giải thích tiếng Việt</title><style>body{font-family:Inter,system-ui,sans-serif;margin:24px;max-width:980px;color:#0f172a}
        article{border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin:12px 0}.bad{border-color:#fecdd3;background:#fff1f2}
        .old{color:#64748b}.k{font-weight:700}small{color:#be123c}</style></head><body><h1>Giải thích tiếng Việt — bản nháp</h1>
        <p>Chưa có gì được ghi vào cơ sở dữ liệu. Xóa dòng tương ứng trong drafts.jsonl để bỏ câu nào.</p>
        """);
    foreach (var d in drafts)
    {
        html.Append($"<article class=\"{(d.Problems.Count > 0 ? "bad" : "")}\"><div class=\"k\">q-{d.VersionId} · {Enc(d.Skill)} {Enc(d.Cefr)}</div>");
        html.Append($"<p>{Enc(d.Prompt)}</p><p>{string.Join(" · ", d.Options.Select(o => o == d.Correct ? $"<b>{Enc(o)}</b>" : Enc(o)))}</p>");
        html.Append($"<p class=\"old\">Cũ: {Enc(d.OldRationale)}</p><p>Mới: {Enc(d.RationaleVi)}</p><p>Lỗi thường gặp: {Enc(d.CommonMistakeVi)}</p>");
        foreach (var p in d.Problems) html.Append($"<small>{Enc(p)}</small><br>");
        html.Append("</article>");
    }
    return html.Append("</body></html>").ToString();
}

static string Enc(string? text) => WebUtility.HtmlEncode(text ?? "");

static int Usage()
{
    Console.Error.WriteLine("Usage: --self-check | --env <.env> --out <dir> [--limit N] [--short-under N] [--model M] | --env <.env> --apply <drafts.jsonl> --coordinator <userId>");
    return 2;
}

static int SelfCheck()
{
    var failures = new List<string>();
    Draft D(string rationale, string mistake = "") => new()
    {
        VersionId = 1, Prompt = "There ___ a cat on the sofa.", Options = ["are", "am", "be", "is"], Correct = "is",
        RationaleVi = rationale, CommonMistakeVi = mistake,
    };
    void Expect(bool holds, string what) { if (!holds) failures.Add(what); }

    Expect(ExplanationRules.Problems(D("Dùng \"is\" vì \"a cat\" là danh từ số ít. \"are\" chỉ dùng với danh từ số nhiều như \"two cats\".")).Count == 0,
        "a good explanation was refused");
    Expect(ExplanationRules.Problems(D("Use there is with one thing, and there are with more than one.")).Count > 0, "English was accepted");
    Expect(ExplanationRules.Problems(D("Đáp án đúng là D vì danh từ \"cat\" ở dạng số ít nên dùng is.")).Count > 0, "a letter was accepted");
    Expect(ExplanationRules.Problems(D("Dùng động từ số ít vì chủ ngữ là một con mèo, nên chọn phương án phù hợp.")).Count > 0,
        "an explanation without the answer was accepted");
    Expect(ExplanationRules.Problems(D("Dùng \"is\" vì \"a cat\" là danh từ số ít, còn \"are\" dùng cho số nhiều.", "Students choose are.")).Count > 0,
        "an English mistake note was accepted");
    var sentence = D("Trạng từ always đứng sau động từ to be, nên She is always happy là câu đúng.");
    sentence = new Draft { VersionId = 1, Prompt = "Choose the correct sentence.", Options = ["She is always happy.", "She always is happy."],
        Correct = "She is always happy.", RationaleVi = sentence.RationaleVi };
    Expect(ExplanationRules.Problems(sentence).Count == 0, "a sentence answer quoted without its full stop was refused");
    Expect(ExplanationRules.Read("""[{"questionId":1,"rationaleVi":"x","commonMistakeVi":""}]""") is [{ QuestionId: 1 }], "a list was not read");
    Expect(ExplanationRules.Read("""{"explanations":[{"questionId":2,"rationaleVi":"x","commonMistakeVi":""}]}""") is [{ QuestionId: 2 }], "a wrapped list was not read");
    Expect(ExplanationRules.Read("nonsense") is null, "nonsense was read");
    Expect(ExplanationRules.Prompt([D("")]).Contains("correctAnswer\":\"is\"", StringComparison.Ordinal), "the prompt lost the answer key");
    Expect(!ExplanationRules.Prompt([D("")]).Contains("studentId", StringComparison.OrdinalIgnoreCase), "the prompt names a student");

    foreach (var failure in failures) Console.WriteLine("FAIL: " + failure);
    Console.WriteLine(failures.Count == 0 ? "SELF-CHECK PASSED" : $"SELF-CHECK FAILED ({failures.Count})");
    return failures.Count == 0 ? 0 : 1;
}

internal sealed class SignedIn(long id) : ICurrentUserService
{
    public string? UserId => id.ToString(System.Globalization.CultureInfo.InvariantCulture);
    public string? Email => null;
    public bool IsAuthenticated => true;
    public string? IpAddress => null;
    public string? UserAgent => null;
}
