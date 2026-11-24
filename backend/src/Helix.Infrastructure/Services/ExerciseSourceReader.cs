using System.Xml;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;

namespace Helix.Infrastructure.Services;

// Text for the AI and the mentor's source panel. PDF text comes from the catalog reader (text layer only, no OCR);
// DOCX keeps list labels, highlighted answers and underlines, which carry answer keys in many worksheets.
public sealed class ExerciseSourceReader(ICatalogDocumentReader catalogReader, IFileStorageService storage) : IExerciseSourceReader
{
    private const int SectionCharacters = 6000;
    private const int MaxTextCharacters = 300000;

    public async Task<IReadOnlyList<ExtractedExercisePage>> ReadAsync(byte[] content, string fileName, CancellationToken ct)
    {
        var extension = Path.GetExtension(fileName).ToLowerInvariant();
        var pages = new List<ExtractedExercisePage>();
        void Add(string text, IReadOnlyList<string> warnings)
        {
            text = text.Replace("\0", "").Trim();
            for (var offset = 0; offset < text.Length;)
            {
                if (pages.Count >= ExerciseRules.MaxPages) throw Invalid("EXERCISE_DOCUMENT_TOO_LONG", "This file is too long. Split it into smaller files.");
                var length = Math.Min(SectionCharacters, text.Length - offset);
                if (offset + length < text.Length)
                {
                    var boundary = text.LastIndexOf('\n', offset + length - 1, length);
                    if (boundary >= offset) length = boundary - offset + 1;
                }
                pages.Add(new(pages.Count + 1, text.Substring(offset, length),
                    ExerciseExtraction.TextMethod, offset == 0 ? warnings : [], ""));
                offset += length;
            }
        }

        if (extension == ".pdf")
        {
            CatalogDocumentText read;
            try { read = catalogReader.Read(content, fileName, ct); }
            catch (ConflictException e) when (e.Code == "CATALOG_DOCUMENT_SCAN_UNSUPPORTED")
            { throw Invalid("EXERCISE_DOCUMENT_SCANNED", "This PDF is a scanned image. Upload a Word file or a PDF with selectable text."); }
            catch (ConflictException e) when (e.Code == "CATALOG_DOCUMENT_PAGE_LIMIT" || e.Code == "CATALOG_DOCUMENT_TEXT_LIMIT")
            { throw Invalid("EXERCISE_DOCUMENT_TOO_LONG", "This file is too long. Split it into smaller files."); }
            catch (ConflictException)
            { throw Invalid("EXERCISE_DOCUMENT_INVALID", "This file could not be read. Export it again and retry."); }
            foreach (var group in read.Segments.GroupBy(s => s.PageNumber))
                Add(string.Join("\n", group.Select(s => s.Text)), []);
            return pages;
        }
        if (extension != ".docx") throw Invalid("EXERCISE_DOCUMENT_FORMAT", "Choose a PDF or DOCX file.");

        string text;
        using (var stream = new MemoryStream(content, writable: false))
        {
            try
            {
                // Rich reading keeps generated list letters (A., B.) and highlighted answers; fall back to plain text.
                try { text = string.Join("\n", LocalExerciseWordService.ReadParagraphs(stream, lenient: true)); }
                catch (InvalidDataException) { text = LocalExerciseWordService.ReadCatalogText(stream); }
            }
            catch (Exception e) when (e is InvalidDataException or XmlException or ArgumentException or OverflowException or FormatException)
            {
                throw Invalid("EXERCISE_DOCUMENT_INVALID", "This is not a safe, standard DOCX file. Export a new .docx from Word and try again.");
            }
        }
        if (text.Length > MaxTextCharacters) throw Invalid("EXERCISE_DOCUMENT_TOO_LONG", "This file is too long. Split it into smaller files.");
        Add(text, []);
        if (pages.Count == 0) return pages;

        var keys = new List<string>();
        try
        {
            using var stream = new MemoryStream(content, writable: false);
            foreach (var image in EmbeddedWordImageReader.Read(stream))
            {
                ct.ThrowIfCancellationRequested();
                if (pages.Count >= ExerciseRules.MaxPages) break;
                using var imageContent = new MemoryStream(image.Bytes, writable: false);
                var key = await storage.UploadFileAsync(imageContent, image.Name, image.Mime, ct);
                keys.Add(key);
                pages.Add(new(pages.Count + 1, "", ExerciseExtraction.ImageMethod, [], key));
            }
        }
        catch (Exception e) when (e is InvalidDataException or XmlException)
        {
            // Images are optional; the questions still come from the text.
        }
        catch
        {
            foreach (var key in keys)
                try { await storage.DeleteFileAsync(key, CancellationToken.None); } catch { /* Preserve the original failure. */ }
            throw;
        }
        return pages;
    }

    private static ConflictException Invalid(string code, string message) => new(message, code);
}
