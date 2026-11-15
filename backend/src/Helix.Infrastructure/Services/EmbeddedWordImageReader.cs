using System.Buffers.Binary;
using System.IO.Compression;
using System.Xml;
using System.Xml.Linq;

namespace Helix.Infrastructure.Services;

// Only used after LocalExerciseWordService has validated the package limits.
internal static class EmbeddedWordImageReader
{
    internal record Image(string Name, string Mime, byte[] Bytes);
    public static IReadOnlyList<Image> Read(Stream source)
    {
        source.Position = 0;
        using var zip = new ZipArchive(source, ZipArchiveMode.Read, leaveOpen: true);
        XDocument? Xml(string name)
        {
            var part = zip.GetEntry(name);
            if (part is null) return null;
            using var stream = part.Open();
            using var reader = XmlReader.Create(stream, new()
            {
                DtdProcessing = DtdProcessing.Prohibit,
                XmlResolver = null,
                MaxCharactersInDocument = 10 * 1024 * 1024
            });
            return XDocument.Load(reader);
        }
        var document = Xml("word/document.xml");
        var relationships = Xml("word/_rels/document.xml.rels");
        if (document is null || relationships is null) return [];
        XNamespace r = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
        XNamespace a = "http://schemas.openxmlformats.org/drawingml/2006/main";
        XNamespace v = "urn:schemas-microsoft-com:vml";
        XNamespace rel = "http://schemas.openxmlformats.org/package/2006/relationships";
        var ids = document.Descendants().Where(e => e.Name == a + "blip" || e.Name == v + "imagedata")
            .Select(e => (string?)(e.Attribute(r + "embed") ?? e.Attribute(r + "id"))).Where(id => id != null).Distinct().ToArray();
        var result = new List<Image>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var id in ids)
        {
            var relation = relationships.Root?.Elements(rel + "Relationship").SingleOrDefault(e => (string?)e.Attribute("Id") == id);
            var target = (string?)relation?.Attribute("Target");
            // Never fetch external URLs, normalize traversal, or trust arbitrary media.
            if (relation is null || (string?)relation.Attribute("TargetMode") == "External" || target is null
                || !target.StartsWith("media/", StringComparison.Ordinal) || target.Contains("..") || target.Contains('\\')
                || (string?)relation.Attribute("Type") != r.NamespaceName + "/image")
                continue;
            var entry = zip.GetEntry("word/" + target);
            if (entry is null || !seen.Add(entry.FullName)) continue;
            var extension = Path.GetExtension(target).ToLowerInvariant();
            if (extension is not (".png" or ".jpg" or ".jpeg")) continue;
            using var input = entry.Open();
            using var data = new MemoryStream();
            input.CopyTo(data); // Each entry is bounded to 10 MB by package validation.
            var bytes = data.ToArray();
            if (!SafeDimensions(bytes, extension))
                throw new InvalidDataException("Invalid or oversized embedded Word image.");
            result.Add(new(Path.GetFileName(target), extension == ".png" ? "image/png" : "image/jpeg", bytes));
            if (result.Count >= 60)
                throw new InvalidDataException("Word contains too many embedded images.");
        }
        return result;
    }
    private static bool SafeDimensions(byte[] bytes, string extension)
    {
        static bool Bounded(int width, int height) =>
            width > 0 && height > 0 && width <= 12000 && height <= 12000
            && (long)width * height <= 30_000_000;
        if (extension == ".png")
            return bytes.Length >= 24 && bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
                && bytes.AsSpan(12, 4).SequenceEqual("IHDR"u8)
                && Bounded(BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(16, 4)), BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(20, 4)));
        if (bytes.Length < 4 || bytes[0] != 0xff || bytes[1] != 0xd8) return false;
        for (var i = 2; i + 3 < bytes.Length;)
        {
            if (bytes[i++] != 0xff) return false;
            while (i < bytes.Length && bytes[i] == 0xff) i++;
            if (i >= bytes.Length) return false;
            var marker = bytes[i++];
            if (marker is 0xd9 or 0xda) return false;
            if (marker is 0x01 or >= 0xd0 and <= 0xd8) continue;
            if (i + 1 >= bytes.Length) return false;
            var length = BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(i, 2));
            if (length < 2 || i + length > bytes.Length) return false;
            if (marker is >= 0xc0 and <= 0xcf && marker is not (0xc4 or 0xc8 or 0xcc))
                return length >= 8 && Bounded(BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(i + 5, 2)), BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(i + 3, 2)));
            i += length;
        }
        return false;
    }
}
