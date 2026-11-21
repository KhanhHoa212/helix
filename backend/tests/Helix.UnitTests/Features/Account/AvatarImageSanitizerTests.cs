using System.Buffers.Binary;
using System.Text;
using Helix.Application.Features.Account;
using Xunit;

namespace Helix.UnitTests.Features.Account;

public class AvatarImageSanitizerTests
{
    [Fact]
    public void Sanitize_JpegWithExifSegment_RemovesExifAndKeepsImageSegments()
    {
        // Arrange — SOI, APP0 (JFIF), APP1 (EXIF with "GPS"), SOF0, SOS + scan data, EOI.
        var jpeg = Concat(
            [0xFF, 0xD8],
            Segment(0xE0, Encoding.ASCII.GetBytes("JFIF\0")),
            Segment(0xE1, Encoding.ASCII.GetBytes("Exif\0\0GPS-SECRET")),
            Segment(0xC0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
            Segment(0xDA, [1, 1, 0, 0, 0x3F, 0]),
            [0x12, 0x34, 0xFF, 0xD9]);

        // Act
        var result = AvatarImageSanitizer.Sanitize(jpeg);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(AvatarImageFormat.Jpeg, result.Format);
        Assert.DoesNotContain("GPS-SECRET", Encoding.ASCII.GetString(result.Content));
        Assert.Contains("JFIF", Encoding.ASCII.GetString(result.Content));
        Assert.Equal(new byte[] { 0xFF, 0xD9 }, result.Content[^2..]);
    }

    [Fact]
    public void Sanitize_JpegWithoutFrameHeader_ReturnsNull()
    {
        var jpeg = Concat([0xFF, 0xD8], Segment(0xDA, [1, 1, 0, 0, 0x3F, 0]), [0xFF, 0xD9]);

        Assert.Null(AvatarImageSanitizer.Sanitize(jpeg));
    }

    [Fact]
    public void Sanitize_PngWithTextAndExifChunks_RemovesMetadataChunks()
    {
        // Arrange
        var png = Concat(
            [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
            PngChunk("IHDR", new byte[13]),
            PngChunk("tEXt", Encoding.ASCII.GetBytes("Author\0SECRET-NAME")),
            PngChunk("eXIf", Encoding.ASCII.GetBytes("GPS-SECRET")),
            PngChunk("IDAT", [1, 2, 3]),
            PngChunk("IEND", []));

        // Act
        var result = AvatarImageSanitizer.Sanitize(png);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(AvatarImageFormat.Png, result.Format);
        var text = Encoding.ASCII.GetString(result.Content);
        Assert.DoesNotContain("SECRET", text);
        Assert.Contains("IDAT", text);
        Assert.EndsWith("IEND", text[..^4]);
    }

    [Fact]
    public void Sanitize_WebPWithExifChunk_RemovesChunkClearsFlagAndRewritesRiffSize()
    {
        // Arrange — VP8X with the EXIF flag (0x08) set, an image chunk and an EXIF chunk.
        var vp8x = new byte[10];
        vp8x[0] = 0x08;
        var body = Concat(
            Encoding.ASCII.GetBytes("WEBP"),
            RiffChunk("VP8X", vp8x),
            RiffChunk("VP8 ", [1, 2, 3, 4]),
            RiffChunk("EXIF", Encoding.ASCII.GetBytes("GPS-SECRET")));
        var webp = Concat(Encoding.ASCII.GetBytes("RIFF"), LittleEndian((uint)body.Length), body);

        // Act
        var result = AvatarImageSanitizer.Sanitize(webp);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(AvatarImageFormat.WebP, result.Format);
        Assert.DoesNotContain("GPS-SECRET", Encoding.ASCII.GetString(result.Content));
        Assert.Equal((uint)(result.Content.Length - 8), BinaryPrimitives.ReadUInt32LittleEndian(result.Content.AsSpan(4, 4)));
        Assert.Equal(0, result.Content[20] & 0x08); // VP8X flags byte: RIFF(12) + chunk header(8)
    }

    [Theory]
    [InlineData("%PDF-1.7 not an image")]
    [InlineData("<svg xmlns='http://www.w3.org/2000/svg'></svg>")]
    [InlineData("")]
    public void Sanitize_NonImageContent_ReturnsNull(string content)
    {
        Assert.Null(AvatarImageSanitizer.Sanitize(Encoding.UTF8.GetBytes(content)));
    }

    [Fact]
    public void Sanitize_TruncatedPng_ReturnsNull()
    {
        var png = Concat([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], PngChunk("IHDR", new byte[13]));

        Assert.Null(AvatarImageSanitizer.Sanitize(png));
    }

    private static byte[] Segment(byte marker, byte[] payload)
    {
        var length = payload.Length + 2;
        return Concat([0xFF, marker, (byte)(length >> 8), (byte)length], payload);
    }

    private static byte[] PngChunk(string type, byte[] data)
    {
        var length = new byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(length, (uint)data.Length);
        return Concat(length, Encoding.ASCII.GetBytes(type), data, new byte[4]);
    }

    private static byte[] RiffChunk(string type, byte[] data)
    {
        var padding = data.Length % 2 == 1 ? new byte[1] : [];
        return Concat(Encoding.ASCII.GetBytes(type), LittleEndian((uint)data.Length), data, padding);
    }

    private static byte[] LittleEndian(uint value)
    {
        var bytes = new byte[4];
        BinaryPrimitives.WriteUInt32LittleEndian(bytes, value);
        return bytes;
    }

    private static byte[] Concat(params byte[][] parts) => parts.SelectMany(part => part).ToArray();
}
