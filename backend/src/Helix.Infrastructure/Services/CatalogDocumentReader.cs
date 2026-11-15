using System.Text;
using System.Xml;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace Helix.Infrastructure.Services;

// Catalog intake reads text only. It never calls the existing mentor OCR service.
public sealed class CatalogDocumentReader : ICatalogDocumentReader
{
    public CatalogDocumentText Read(byte[] content, string fileName, CancellationToken ct)
    {
        if (content.Length is <= 0 or > 20 * 1024 * 1024) throw Invalid("CATALOG_DOCUMENT_SIZE");
        var extension = Path.GetExtension(fileName).ToLowerInvariant();
        var segments = new List<CatalogExtractedSegment>();
        var warnings = new List<string>();
        var total = 0;
        void Add(string text, int? page, string location)
        {
            text = text.Replace("\0", "").Trim();
            if (text.Length == 0) return;
            total += text.Length;
            if (total > 120000) throw Invalid("CATALOG_DOCUMENT_TEXT_LIMIT");
            // Keep deterministic bounded chunks with a source location, never fake PDF pages for Word/TXT.
            for (var offset = 0; offset < text.Length; offset += 6000)
                segments.Add(new(page, offset == 0 ? location : $"{location} · continued {offset / 6000 + 1}",
                    text.Substring(offset, Math.Min(6000, text.Length - offset))));
        }
        try
        {
            ct.ThrowIfCancellationRequested();
            if (extension == ".pdf")
            {
                if (content.Length < 5 || !content.AsSpan(0, 5).SequenceEqual("%PDF-"u8)) throw Invalid("CATALOG_DOCUMENT_INVALID");
                using var pdf = PdfDocument.Open(content);
                if (pdf.NumberOfPages > 100) throw Invalid("CATALOG_DOCUMENT_PAGE_LIMIT");
                for (var pageNumber = 1; pageNumber <= pdf.NumberOfPages; pageNumber++)
                {
                    ct.ThrowIfCancellationRequested();
                    var text = ContentOrderTextExtractor.GetText(pdf.GetPage(pageNumber));
                    if (string.IsNullOrWhiteSpace(text)) warnings.Add($"CATALOG_UNREADABLE_PAGE:{pageNumber}");
                    else Add(text, pageNumber, $"Page {pageNumber}");
                }
                warnings.Add("CATALOG_PDF_LAYOUT_CHECK");
            }
            else if (extension == ".docx")
            {
                using var stream = new MemoryStream(content, writable: false);
                Add(LocalExerciseWordService.ReadCatalogText(stream), null, "Document text");
                warnings.Add("CATALOG_DOCX_TEXT_ONLY");
            }
            else if (extension is ".txt" or ".md" or ".markdown")
            {
                var text = new UTF8Encoding(false, true).GetString(content).TrimStart('\uFEFF');
                if (text.Count(ch => char.IsControl(ch) && ch is not ('\n' or '\r' or '\t')) > 0)
                    throw Invalid("CATALOG_DOCUMENT_INVALID");
                Add(text, null, "Document text");
            }
            else throw Invalid("CATALOG_DOCUMENT_FORMAT");
        }
        catch (Exception e) when (e is InvalidDataException or XmlException or DecoderFallbackException ||
            e.GetType().Namespace?.StartsWith("UglyToad.PdfPig", StringComparison.Ordinal) == true)
        {
            throw Invalid("CATALOG_DOCUMENT_INVALID");
        }
        if (segments.Sum(s => s.Text.Count(char.IsLetterOrDigit)) < 20)
            throw Invalid(extension == ".pdf" ? "CATALOG_DOCUMENT_SCAN_UNSUPPORTED" : "CATALOG_DOCUMENT_NO_TEXT");
        return new(extension == ".pdf" ? "application/pdf" : extension == ".docx"
            ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain", segments, warnings);
    }

    private static ConflictException Invalid(string code) => new("The document could not be read. Choose a supported text document or split a large file.", code);
}
