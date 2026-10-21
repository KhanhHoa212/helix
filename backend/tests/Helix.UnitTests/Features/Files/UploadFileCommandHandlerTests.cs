using System.Text;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Files.Commands.UploadFile;
using Moq;

namespace Helix.UnitTests.Features.Files;

public class UploadFileCommandHandlerTests
{
    private readonly Mock<IFileStorageService> _storageMock = new();
    private readonly UploadFileCommandHandler _handler;

    public UploadFileCommandHandlerTests()
    {
        _handler = new UploadFileCommandHandler(_storageMock.Object);
    }

    [Fact]
    public async Task Handle_WithValidCommand_ReturnsStorageKey()
    {
        // Arrange
        const string expectedKey = "uploads/2026/09/11/abc123_sample.pdf";
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes("test"));
        var command = new UploadFileCommand(stream, "sample.pdf", "application/pdf", 4);

        _storageMock
            .Setup(x => x.UploadFileAsync(
                It.IsAny<Stream>(), "sample.pdf", "application/pdf", It.IsAny<CancellationToken>()))
            .ReturnsAsync(expectedKey);

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(expectedKey, result.StorageKey);
        Assert.Equal("sample.pdf", result.FileName);
        _storageMock.Verify(x => x.UploadFileAsync(
            It.IsAny<Stream>(), "sample.pdf", "application/pdf", It.IsAny<CancellationToken>()), Times.Once);
    }
}
