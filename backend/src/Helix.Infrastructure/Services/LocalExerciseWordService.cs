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
            var pages = WordExerciseParser.Sections(ReadParagraphs(source));
            _ = WordExerciseParser.Suggest(pages);
        }
        catch (WordExerciseFormatException e)
        {
            throw new Helix.Application.Common.Exceptions.ValidationException("File", e.Message);
        }
        catch (Exception e) when (e is InvalidDataException or XmlException or ArgumentException or OverflowException or FormatException)
        {
            // Never return XML, paths, or document contents from parser exceptions.
            throw new Helix.Application.Common.Exceptions.ValidationException("File",
                "Cannot import this DOCX. Use numbered MCQs and simple lists, without tables/drawings/formulas. Keys: Answer: B, numbered ANSWER KEY, or cyan option labels. Separate explanations with Explanation: or Giải Thích:. Legacy .doc is not supported.");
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
        return WordExerciseParser.Sections(ReadParagraphs(buffer));
    }

    private static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private static string? Val(XElement? element) => (string?)element?.Attribute(W + "val");

    // Pure, bounded ZIP/XML reader. No archive extraction, external relationships or executable content.
    public static IReadOnlyList<string> ReadParagraphs(Stream source)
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
        var body = document.Root?.Element(W + "body") ?? throw new InvalidDataException("Missing Word body.");
        // Fail explicitly instead of silently losing essential visual / alternate / revision content.
        var unsupported = new HashSet<string>(["drawing", "pict", "object", "altChunk", "oMath", "oMathPara",
            "txbxContent", "del", "ins", "fldSimple", "fldChar", "footnoteReference", "endnoteReference", "tbl", "vMerge", "gridSpan"]);
        if (body.Descendants().Any(e => unsupported.Contains(e.Name.LocalName)))
            throw new InvalidDataException("Word contains unsupported visual, field, merged-table or tracked-change content.");
        var numbering = Read("word/numbering.xml");
        var styles = Read("word/styles.xml");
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
