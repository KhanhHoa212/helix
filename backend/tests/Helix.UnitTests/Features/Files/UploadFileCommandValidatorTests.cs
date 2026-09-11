using System.Text;
using Helix.Application.Features.Files;
using Helix.Application.Features.Files.Commands.UploadFile;

namespace Helix.UnitTests.Features.Files;

public class UploadFileCommandValidatorTests
{
    private readonly UploadFileCommandValidator _validator = new();

    private static UploadFileCommand CreateCommand(
        string fileName = "sample.pdf",
        string contentType = "application/pdf",
        long fileSize = 1024)
    {
        return new UploadFileCommand(
            new MemoryStream(Encoding.UTF8.GetBytes("test")),
            fileName,
            contentType,
            fileSize);
    }

    [Fact]
    public void Validate_WithValidFile_Succeeds()
    {
        // Arrange
        var command = CreateCommand();

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenExtensionNotAllowed_Fails()
    {
        // Arrange
        var command = CreateCommand(fileName: "malware.exe", contentType: "application/octet-stream");

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UploadFileCommand.FileName));
    }

    [Fact]
    public void Validate_WhenFileExceedsMaxSize_Fails_BR41()
    {
        // Arrange — BR-41 default limit is 10 MB.
        var command = CreateCommand(fileSize: FileUploadPolicy.MaxFileSizeBytes + 1);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UploadFileCommand.FileSize));
    }

    [Fact]
    public void Validate_WhenFileIsEmpty_Fails()
    {
        // Arrange
        var command = CreateCommand(fileSize: 0);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }
}
