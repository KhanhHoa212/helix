using System.Buffers.Binary;
using System.Text;

namespace Helix.Application.Features.Account;

public sealed record AvatarImageFormat(string Extension, string ContentType)
{
    public static readonly AvatarImageFormat Jpeg = new("jpg", "image/jpeg");
    public static readonly AvatarImageFormat Png = new("png", "image/png");
    public static readonly AvatarImageFormat WebP = new("webp", "image/webp");
}

public sealed record SanitizedAvatarImage(AvatarImageFormat Format, byte[] Content);

/// <summary>
/// Recognises a profile picture by its bytes (never by the client's file name or content type) and
/// removes embedded metadata before it is stored. Phone photos carry EXIF data such as the GPS
/// position where the picture was taken; avatars of students (often minors) must not publish it.
/// Only JPEG, PNG and WebP are accepted. Anything that does not parse as one of them is rejected.
/// </summary>
public static class AvatarImageSanitizer
{
    /// <summary>Returns the cleaned image, or null when the data is not a well-formed JPEG, PNG or WebP.</summary>
    public static SanitizedAvatarImage? Sanitize(byte[] data)
    {
        ArgumentNullException.ThrowIfNull(data);

        if (data.Length >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF)
        {
            var jpeg = SanitizeJpeg(data);
            return jpeg is null ? null : new SanitizedAvatarImage(AvatarImageFormat.Jpeg, jpeg);
        }

        if (data.Length >= PngSignature.Length && data.AsSpan(0, PngSignature.Length).SequenceEqual(PngSignature))
        {
            var png = SanitizePng(data);
            return png is null ? null : new SanitizedAvatarImage(AvatarImageFormat.Png, png);
        }

        if (data.Length >= 12 && FourCc(data, 0) == "RIFF" && FourCc(data, 8) == "WEBP")
        {
            var webp = SanitizeWebP(data);
            return webp is null ? null : new SanitizedAvatarImage(AvatarImageFormat.WebP, webp);
        }

        return null;
    }

    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    // JPEG: copy every segment up to the start of scan except APP1 (EXIF/XMP), APP3–APP13
    // (incl. APP13 Photoshop/IPTC), APP15 and comments. APP0 (JFIF), APP2 (ICC colour profile)
    // and APP14 (Adobe colour transform) are kept because decoders need them to show colours right.
    private static byte[]? SanitizeJpeg(byte[] data)
    {
        using var output = new MemoryStream(data.Length);
        output.WriteByte(0xFF);
        output.WriteByte(0xD8);

        var pos = 2;
        var sawFrame = false;
        while (true)
        {
            if (pos >= data.Length || data[pos] != 0xFF) return null;
            while (pos < data.Length && data[pos] == 0xFF) pos++; // fill bytes
            if (pos >= data.Length) return null;

            var marker = data[pos++];
            if (marker == 0xD9 || marker == 0x00) return null; // end of image before any scan / invalid

            if (marker is >= 0xD0 and <= 0xD7 or 0x01)
            {
                output.WriteByte(0xFF);
                output.WriteByte(marker);
                continue;
            }

            if (pos + 2 > data.Length) return null;
            var segmentLength = (data[pos] << 8) | data[pos + 1];
            if (segmentLength < 2 || pos + segmentLength > data.Length) return null;

            if (marker == 0xDA) // start of scan: the compressed image follows unchanged
            {
                if (!sawFrame) return null;
                output.WriteByte(0xFF);
                output.WriteByte(marker);
                output.Write(data, pos, data.Length - pos);
                return output.ToArray();
            }

            if (marker is (>= 0xC0 and <= 0xC3) or (>= 0xC5 and <= 0xC7) or (>= 0xC9 and <= 0xCB) or (>= 0xCD and <= 0xCF))
            {
                sawFrame = true;
            }

            var drop = marker is 0xE1 or (>= 0xE3 and <= 0xED) or 0xEF or 0xFE;
            if (!drop)
            {
                output.WriteByte(0xFF);
                output.WriteByte(marker);
                output.Write(data, pos, segmentLength);
            }

            pos += segmentLength;
        }
    }

    private static readonly HashSet<string> PngMetadataChunks = new(StringComparer.Ordinal)
    {
        "eXIf", "tEXt", "zTXt", "iTXt", "tIME"
    };

    // PNG: copy chunks in order, dropping textual/EXIF/time metadata. Anything after IEND is discarded.
    private static byte[]? SanitizePng(byte[] data)
    {
        using var output = new MemoryStream(data.Length);
        output.Write(PngSignature);

        var pos = PngSignature.Length;
        var first = true;
        var sawImageData = false;
        while (true)
        {
            if (pos + 12 > data.Length) return null;
            var length = BinaryPrimitives.ReadUInt32BigEndian(data.AsSpan(pos, 4));
            if (length > int.MaxValue || pos + 12L + length > data.Length) return null;

            var type = FourCc(data, pos + 4);
            if (first && type != "IHDR") return null;
            first = false;

            var chunkSize = 12 + (int)length;
            if (type == "IDAT") sawImageData = true;
            if (!PngMetadataChunks.Contains(type))
            {
                output.Write(data, pos, chunkSize);
            }

            pos += chunkSize;
            if (type == "IEND")
            {
                return sawImageData ? output.ToArray() : null;
            }
        }
    }

    // WebP (RIFF container): drop the EXIF and XMP chunks, clear their flags in VP8X and rewrite
    // the RIFF size. Image chunks are copied unchanged.
    private static byte[]? SanitizeWebP(byte[] data)
    {
        var riffSize = BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(4, 4));
        if (riffSize < 4 || riffSize + 8L > data.Length) return null;
        var end = (int)riffSize + 8;

        using var chunks = new MemoryStream(data.Length);
        var pos = 12;
        var sawImage = false;
        while (pos < end)
        {
            if (pos + 8 > end) return null;
            var type = FourCc(data, pos);
            var size = BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(pos + 4, 4));
            var padded = size + (size & 1);
            if (pos + 8L + padded > end) return null;

            var chunkTotal = 8 + (int)padded;
            if (type is "VP8 " or "VP8L" or "ANMF") sawImage = true;

            if (type is "EXIF" or "XMP ")
            {
                pos += chunkTotal;
                continue;
            }

            var start = chunks.Position;
            chunks.Write(data, pos, chunkTotal);
            if (type == "VP8X" && size >= 1)
            {
                // Flags byte: bit 3 = EXIF present, bit 2 = XMP present.
                var buffer = chunks.GetBuffer();
                buffer[start + 8] = (byte)(buffer[start + 8] & ~0x0C);
            }

            pos += chunkTotal;
        }

        if (!sawImage) return null;

        var body = chunks.ToArray();
        var result = new byte[12 + body.Length];
        Encoding.ASCII.GetBytes("RIFF").CopyTo(result, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(result.AsSpan(4, 4), (uint)(4 + body.Length));
        Encoding.ASCII.GetBytes("WEBP").CopyTo(result, 8);
        body.CopyTo(result, 12);
        return result;
    }

    private static string FourCc(byte[] data, int offset) =>
        Encoding.ASCII.GetString(data, offset, 4);
}
