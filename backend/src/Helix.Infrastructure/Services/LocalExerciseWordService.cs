using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;

namespace Helix.Infrastructure.Services;

public class LocalExerciseWordService(IFileStorageService storage) : IExerciseWordService
{
    public void Validate(Stream source)
    {
        try
        {
            // Validate package safety, size limits, ZIP integrity, and XML structure.
            // Full content extraction and question parsing are deferred to the background worker.
            _ = LoadPackage(source);
        }
        catch (Exception e) when (e is InvalidDataException or XmlException or ArgumentException or OverflowException or FormatException)
        {
            // Never return XML, paths, or document contents from parser exceptions.
            throw new Helix.Application.Common.Exceptions.ValidationException("File",
                "This is not a safe, standard DOCX file. Export a new .docx from Word and try again.");
        }
        finally { if (source.CanSeek) source.Position = 0; }
    }

    public async Task<IReadOnlyList<ExtractedExercisePage>> ExtractAsync(string sourceKey, CancellationToken cancellationToken)
    {
        await using var input = await storage.DownloadFileAsync(sourceKey, cancellationToken)
            ?? throw new InvalidDataException("Missing Word source.");
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int count;
        while ((count = await input.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + count > ExerciseRules.MaxPdfBytes) throw new InvalidDataException("Oversized Word source.");
            buffer.Write(chunk, 0, count);
        }
        buffer.Position = 0;
        cancellationToken.ThrowIfCancellationRequested();
        var pages = ReadPages(buffer).ToList();
        if (pages[0].Method != "docx-manual") return pages;
        var keys = new List<string>();
        try
        {
            foreach (var image in EmbeddedWordImageReader.Read(buffer))
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (pages.Count >= ExerciseRules.MaxPages) throw new InvalidDataException("Word contains too many images.");
                using var content = new MemoryStream(image.Bytes, writable: false);
                var key = await storage.UploadFileAsync(content, image.Name, image.Mime, cancellationToken);
                keys.Add(key);
                pages.Add(new(pages.Count + 1, "Embedded Word image. Compare with the original file before using it in a question.",
                    "docx-image", ["Image extracted separately; original Word layout is not preserved. Add it to a question explicitly and check for answer markings."], key));
            }
            return pages;
        }
        catch
        {
            foreach (var key in keys)
                try { await storage.DeleteFileAsync(key, CancellationToken.None); } catch { /* Preserve original extraction failure. */ }
            throw;
        }
    }

    // Reuse the existing safe DOCX package loader for catalog text extraction.
    // This does not use the mentor worksheet parser or fabricate page layout.
    internal static string ReadCatalogText(Stream source)
    {
        var package = LoadPackage(source);
        var body = package.Document.Root?.Element(W + "body") ?? throw new InvalidDataException("Missing Word body.");
        return string.Join("\n", body.Descendants(W + "p").Select(Text));
    }

    private static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private static string? Val(XElement? element) => (string?)element?.Attribute(W + "val");

    private sealed record WordPackage(XDocument Document, XDocument? Numbering, XDocument? Styles);

    public static IReadOnlyList<ExtractedExercisePage> ReadPages(Stream source)
    {
        var package = LoadPackage(source);
        try
        {
            var body = package.Document.Root?.Element(W + "body") ?? throw new InvalidDataException("Missing Word body.");
            if (body.Elements(W + "p").Any(p => HopeTaskWordParser.IsTaskHeading(Text(p))))
                return ReadTaskPages(body, package.Numbering);
            var paragraphs = ReadParagraphs(package);
            return VerbFormWordParser.IsWorksheet(paragraphs)
                ? VerbFormWordParser.Sections(paragraphs) : WordExerciseParser.Sections(paragraphs);
        }
        catch (Exception e) when (e is InvalidDataException or FormatException or OverflowException)
        {
            // This is mentor-only source evidence, not student-visible questions.
            // Keep a bounded text preview so manual authoring does not start from a
            // blank screen. It never claims to preserve the original Word layout.
            var body = package.Document.Root?.Element(W + "body");
            return [new(1,
                body is null ? "No readable text was found. Download the original Word file."
                    : ManualTextPreview(body),
                "docx-manual", ["Text-only preview: tables, images and Word layout may differ. No questions or answers were extracted; compare with the original file before adding them."], "")];
        }
    }

    private static string ManualTextPreview(XElement body)
    {
        const int limit = 30000;
        var preview = new StringBuilder();
        var truncated = false;
        foreach (var paragraph in body.Descendants(W + "p"))
        {
            var line = Text(paragraph);
            if (line.Length == 0) continue;
            var available = limit - preview.Length;
            if (available <= 0) { truncated = true; break; }
            if (preview.Length > 0) preview.Append('\n');
            available = limit - preview.Length;
            preview.Append(line.AsSpan(0, Math.Min(line.Length, available)));
            if (line.Length > available) { truncated = true; break; }
        }
        if (preview.Length == 0) return "No readable text was found. Download the original Word file.";
        if (truncated) preview.Append("\n[Text preview truncated. Download the original Word file for the remaining content.]");
        return preview.ToString();
    }

    private static string Text(XElement element) => string.Concat(element.Descendants().Where(e => e.Name == W + "t" || e.Name == W + "tab" || e.Name == W + "br")
        .Select(e => e.Name == W + "t" ? e.Value : e.Name == W + "tab" ? "\t" : "\n")).Trim();

    private static string TaskText(XElement paragraph)
    {
        var result = new StringBuilder();
        foreach (var run in paragraph.Descendants(W + "r"))
        {
            var value = string.Concat(run.Elements().Select(e => e.Name.LocalName switch
            {
                "t" => e.Value,
                "tab" => "\t",
                "br" or "cr" => "\n",
                "noBreakHyphen" => "\u2011",
                "softHyphen" => "\u00AD",
                "sym" => throw new InvalidDataException("Symbol fonts require manual conversion."),
                _ => ""
            }));
            if (value.Contains("<u>", StringComparison.Ordinal) || value.Contains("</u>", StringComparison.Ordinal))
                throw new InvalidDataException("Reserved underline marker in Word source.");
            var underline = run.Element(W + "rPr")?.Element(W + "u");
            // Underlined words are meaningful in reading questions. A run made only
            // of underscores is already a blank and must stay parseable as text.
            result.Append(underline is not null && Val(underline) is not ("none" or "0") &&
                value.Any(ch => ch is not ('_' or ' ' or '\t' or '\n'))
                ? "<u>" + value + "</u>" : value);
        }
        return result.ToString().Replace("</u><u>", "", StringComparison.Ordinal).Trim();
    }

    private static IReadOnlyList<ExtractedExercisePage> ReadTaskPages(XElement body, XDocument? numbering)
    {
        var unsupported = new HashSet<string>(["drawing", "pict", "object", "altChunk", "oMath", "oMathPara",
            "txbxContent", "del", "ins", "fldSimple", "fldChar", "footnoteReference", "endnoteReference", "vMerge"]);
        if (body.Descendants().Any(e => unsupported.Contains(e.Name.LocalName)))
            throw new InvalidDataException("Unsupported Word content in task-based document.");
        var pages = new List<List<string>>();
        var prefix = new List<string>();
        var inKey = false;
        var total = 0;
        var listCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var block in body.Elements())
        {
            if (block.Name == W + "p")
            {
                var line = TaskText(block);
                var numPr = block.Element(W + "pPr")?.Element(W + "numPr");
                if (numPr is not null && Val(numPr.Element(W + "numId")) is { } numId && numId != "0")
                {
                    if (Val(numPr.Element(W + "ilvl")) is not (null or "0"))
                        throw new InvalidDataException("Multilevel Word lists need manual conversion.");
                    var num = numbering?.Root?.Elements(W + "num").FirstOrDefault(n => (string?)n.Attribute(W + "numId") == numId);
                    var abstractId = Val(num?.Element(W + "abstractNumId"));
                    var level = numbering?.Root?.Elements(W + "abstractNum")
                        .FirstOrDefault(n => (string?)n.Attribute(W + "abstractNumId") == abstractId)?.Elements(W + "lvl")
                        .FirstOrDefault(n => (string?)n.Attribute(W + "ilvl") == "0");
                    if (level is null) throw new InvalidDataException("Unresolved Word numbering.");
                    var start = int.Parse(Val(level.Element(W + "start")) ?? "1");
                    var value = listCounts.TryGetValue(numId, out var previous) ? previous + 1 : start;
                    if (value is < 1 or > 10000) throw new InvalidDataException("Invalid Word counter.");
                    listCounts[numId] = value;
                    var format = Val(level.Element(W + "numFmt"));
                    var label = format switch
                    {
                        "upperLetter" => Letters(value),
                        "lowerLetter" => Letters(value).ToLowerInvariant(),
                        "decimal" => value.ToString(System.Globalization.CultureInfo.InvariantCulture),
                        _ => throw new InvalidDataException("Unsupported Word numbering format.")
                    };
                    var template = Val(level.Element(W + "lvlText")) ?? "%1.";
                    if (!template.Contains("%1", StringComparison.Ordinal) || template.Contains("%2", StringComparison.Ordinal))
                        throw new InvalidDataException("Unsupported Word numbering template.");
                    var listPrefix = template.Replace("%1", label, StringComparison.Ordinal);
                    // Decimal list markers in these passages are visual paragraph bullets,
                    // not question delimiters; lettered lists can supply missing A-D labels.
                    if (format is "upperLetter" or "lowerLetter" &&
                        !line.StartsWith(listPrefix, StringComparison.OrdinalIgnoreCase))
                        line = listPrefix + " " + line;
                }
                if (line.Length == 0) continue;
                if (line.Length > 30000) throw new InvalidDataException("Word paragraph exceeds limit.");
                if (HopeTaskWordParser.IsTaskHeading(line) && !inKey)
                {
                    if (pages.Count >= 5) throw new InvalidDataException("Too many task sections.");
                    pages.Add([]);
                    if (pages.Count == 1) pages[^1].AddRange(prefix);
                }
                else if (line.Trim().Equals("KEY", StringComparison.OrdinalIgnoreCase))
                {
                    if (pages.Count != 5) throw new InvalidDataException("Answer key appears before all five tasks.");
                    inKey = true;
                    pages.Add([]);
                }
                if (pages.Count == 0) prefix.Add(line);
                else if (!(inKey && line.Trim().Equals("KEY", StringComparison.OrdinalIgnoreCase))) pages[^1].Add(line);
                total += line.Length;
            }
            else if (block.Name == W + "tbl")
            {
                if (pages.Count is < 1 or > 5 || inKey) throw new InvalidDataException("Table outside task body.");
                var rows = block.Elements(W + "tr").ToArray();
                if (rows.Length is < 1 or > 500) throw new InvalidDataException("Unsupported task table size.");
                pages[^1].Add(HopeTaskWordParser.TableStart);
                foreach (var row in rows)
                {
                    var cells = row.Elements(W + "tc").ToArray();
                    if (cells.Length is < 1 or > 8) throw new InvalidDataException("Unsupported task table width.");
                    // One physical cell can span columns; its text stays in one cell.
                    var values = cells.Select(cell => string.Join("\n", cell.Descendants(W + "p").Select(TaskText).Where(s => s.Length > 0))).ToArray();
                    if (values.Any(value => value.Length > 10000)) throw new InvalidDataException("Task table cell exceeds limit.");
                    pages[^1].Add(HopeTaskWordParser.TableRow + string.Join(HopeTaskWordParser.CellSeparator,
                        values.Select(value => value.Replace("\n", HopeTaskWordParser.CellLineSeparator, StringComparison.Ordinal))));
                    total += values.Sum(value => value.Length);
                }
                pages[^1].Add(HopeTaskWordParser.TableEnd);
            }
            if (total > 1_000_000) throw new InvalidDataException("Word text exceeds limit.");
        }
        if (pages.Count != 6 || pages.Any(p => p.Count == 0))
            throw new InvalidDataException("Expected five tasks and a separate answer key.");
        return pages.Select((lines, index) => new ExtractedExercisePage(index + 1, string.Join("\n", lines), "docx-hope-task",
            ["Word task section, not a rendered page. Check every table cell and answer against the original file before approval."], "")).ToArray();
    }

    // Pure, bounded ZIP/XML reader. No archive extraction, external relationships or executable content.
    public static IReadOnlyList<string> ReadParagraphs(Stream source)
    {
        return ReadParagraphs(LoadPackage(source));
    }

    private static WordPackage LoadPackage(Stream source)
    {
        if (!source.CanSeek || source.Length is < 5 or > ExerciseRules.MaxPdfBytes)
            throw new InvalidDataException("Invalid Word length.");
        source.Position = 0;
        using var zip = new ZipArchive(source, ZipArchiveMode.Read, leaveOpen: true);
        if (zip.Entries.Count > 2000 || zip.Entries.Sum(e => e.Length) > 100 * 1024 * 1024 ||
            zip.Entries.Any(e => e.Length > 10 * 1024 * 1024 || e.FullName.Contains("..", StringComparison.Ordinal) ||
                e.FullName.StartsWith('/') || e.FullName.Contains('\\') ||
                e.FullName.Contains("vbaProject", StringComparison.OrdinalIgnoreCase) ||
                e.FullName.StartsWith("word/embeddings/", StringComparison.OrdinalIgnoreCase)) ||
            zip.Entries.Select(e => e.FullName).Distinct(StringComparer.OrdinalIgnoreCase).Count() != zip.Entries.Count)
            throw new InvalidDataException("Unsafe Word package.");

        XDocument? Read(string name, bool required = false)
        {
            var entry = zip.GetEntry(name);
            if (entry is null)
            {
                if (required) throw new InvalidDataException("Missing Word part.");
                return null;
            }
            using var stream = entry.Open();
            using var reader = XmlReader.Create(stream, new XmlReaderSettings
            {
                DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null,
                MaxCharactersInDocument = 10 * 1024 * 1024
            });
            return XDocument.Load(reader);
        }
        var types = Read("[Content_Types].xml", true)!;
        if (!types.Descendants().Any(e => (string?)e.Attribute("PartName") == "/word/document.xml" &&
            (string?)e.Attribute("ContentType") == "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"))
            throw new InvalidDataException("Not a standard DOCX document.");
        var document = Read("word/document.xml", true)!;
        return new(document, Read("word/numbering.xml"), Read("word/styles.xml"));
    }

    private static IReadOnlyList<string> ReadParagraphs(WordPackage package)
    {
        var document = package.Document;
        var body = document.Root?.Element(W + "body") ?? throw new InvalidDataException("Missing Word body.");
        // Fail explicitly instead of silently losing essential visual / alternate / revision content.
        var unsupported = new HashSet<string>(["drawing", "pict", "object", "altChunk", "oMath", "oMathPara",
            "txbxContent", "del", "ins", "fldSimple", "fldChar", "footnoteReference", "endnoteReference", "tbl", "vMerge", "gridSpan"]);
        if (body.Descendants().Any(e => unsupported.Contains(e.Name.LocalName)))
            throw new InvalidDataException("Word contains unsupported visual, field, merged-table or tracked-change content.");
        var numbering = package.Numbering;
        var styles = package.Styles;
        XElement? StyleProperty(string? id, string property, HashSet<string>? visited = null)
        {
            if (id is null) return null;
            visited ??= [];
            if (!visited.Add(id) || visited.Count > 32) throw new InvalidDataException("Cyclic Word style inheritance.");
            var item = styles?.Root?.Elements(W + "style").FirstOrDefault(s => (string?)s.Attribute(W + "styleId") == id)
                ?? throw new InvalidDataException("Unresolved Word style.");
            return item.Element(W + "rPr")?.Element(W + property)
                ?? StyleProperty(Val(item.Element(W + "basedOn")), property, visited);
        }
        var defaultStyleId = (string?)styles?.Root?.Elements(W + "style").FirstOrDefault(s =>
            (string?)s.Attribute(W + "type") == "paragraph" && (string?)s.Attribute(W + "default") == "1")?.Attribute(W + "styleId");
        var counts = new Dictionary<string, int>(StringComparer.Ordinal);
        var paragraphs = new List<string>();
        var total = 0;
        foreach (var paragraph in body.Descendants(W + "p"))
        {
            if (paragraphs.Count >= 10000) throw new InvalidDataException("Too many Word paragraphs.");
            var styleId = Val(paragraph.Element(W + "pPr")?.Element(W + "pStyle"));
            var style = styles?.Root?.Elements(W + "style").FirstOrDefault(s => (string?)s.Attribute(W + "styleId") == styleId);
            var numPr = paragraph.Element(W + "pPr")?.Element(W + "numPr") ?? style?.Element(W + "pPr")?.Element(W + "numPr");
            var prefix = "";
            if (numPr is not null && Val(numPr.Element(W + "numId")) is { } numId && numId != "0")
            {
                var levelId = Val(numPr.Element(W + "ilvl")) ?? "0";
                if (levelId != "0") throw new InvalidDataException("Multilevel Word lists need manual conversion.");
                var num = numbering?.Root?.Elements(W + "num").FirstOrDefault(n => (string?)n.Attribute(W + "numId") == numId);
                var abstractId = Val(num?.Element(W + "abstractNumId"));
                var overrideLevel = num?.Elements(W + "lvlOverride").FirstOrDefault(n => (string?)n.Attribute(W + "ilvl") == levelId);
                var level = overrideLevel?.Element(W + "lvl") ?? numbering?.Root?.Elements(W + "abstractNum")
                    .FirstOrDefault(n => (string?)n.Attribute(W + "abstractNumId") == abstractId)?.Elements(W + "lvl")
                    .FirstOrDefault(n => (string?)n.Attribute(W + "ilvl") == levelId);
                if (level is null) throw new InvalidDataException("Unresolved Word numbering.");
                var start = int.Parse(Val(overrideLevel?.Element(W + "startOverride")) ?? Val(level.Element(W + "start")) ?? "1");
                var value = counts.TryGetValue(numId, out var previous) ? previous + 1 : start;
                if (value is < 1 or > 10000) throw new InvalidDataException("Invalid Word counter.");
                counts[numId] = value;
                var format = Val(level.Element(W + "numFmt"));
                var label = format switch
                {
                    "upperLetter" => Letters(value),
                    "lowerLetter" => Letters(value).ToLowerInvariant(),
                    "decimal" => value.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    "bullet" => "•",
                    _ => throw new InvalidDataException("Unsupported Word numbering format.")
                };
                var template = Val(level.Element(W + "lvlText")) ?? "%1.";
                if (format != "bullet" && (template.Contains("%2", StringComparison.Ordinal) || !template.Contains("%1", StringComparison.Ordinal)))
                    throw new InvalidDataException("Unsupported Word numbering template.");
                prefix = (format == "bullet" ? label : template.Replace("%1", label, StringComparison.Ordinal)) + " ";
            }
            var text = new StringBuilder(prefix);
            foreach (var run in paragraph.Descendants(W + "r"))
            {
                XElement? Property(string name) => run.Element(W + "rPr")?.Element(W + name)
                    ?? StyleProperty(Val(run.Element(W + "rPr")?.Element(W + "rStyle")), name)
                    ?? StyleProperty(styleId ?? defaultStyleId, name)
                    ?? styles?.Root?.Element(W + "docDefaults")?.Element(W + "rPrDefault")?.Element(W + "rPr")?.Element(W + name);
                if (Property("vanish") is { } hidden && Val(hidden) is not ("0" or "false" or "off"))
                    throw new InvalidDataException("Hidden text requires manual review.");
                var runText = string.Concat(run.Elements().Select(e => e.Name.LocalName switch
                {
                    "t" => e.Value,
                    "tab" => "\t",
                    "br" or "cr" => "\n",
                    "noBreakHyphen" => "‑",
                    "softHyphen" => "\u00AD",
                    "sym" => throw new InvalidDataException("Symbol fonts require PDF import."),
                    _ => ""
                }));
                var underline = Property("u");
                if (runText.Contains("<answer-mark>", StringComparison.Ordinal) || runText.Contains("</answer-mark>", StringComparison.Ordinal))
                    throw new InvalidDataException("Reserved import marker in source text.");
                var rendered = underline is not null && Val(underline) != "none" && runText.Trim().Length > 0
                    ? "<u>" + runText + "</u>" : runText;
                var highlight = Val(Property("highlight"));
                text.Append(highlight == "cyan" && runText.Length > 0 ? "<answer-mark>" + rendered + "</answer-mark>" : rendered);
            }
            var result = text.ToString().Replace("</u><u>", "", StringComparison.Ordinal)
                .Replace("</answer-mark><answer-mark>", "", StringComparison.Ordinal).Trim();
            total += result.Length;
            if (total > 1000000) throw new InvalidDataException("Word text exceeds limit.");
            if (result.Length > 0) paragraphs.Add(result);
        }
        if (paragraphs.Count == 0) throw new InvalidDataException("Word document is empty.");
        return paragraphs;
    }

    private static string Letters(int value)
    {
        var result = "";
        while (value > 0) { value--; result = (char)('A' + value % 26) + result; value /= 26; }
        return result;
    }
}
